import { Injectable, Logger } from "@nestjs/common";
import { and, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { AppException } from "@/common/errors";
import { AppConfig } from "@/config";
import { ServiceDatabase, type Tx, schema } from "@/infra/database";
import { InvestorProfileService } from "@/modules/investor-profile/investor-profile.service";
import { MarketService } from "@/modules/market/market.service";
import { SimulationsService } from "@/modules/simulations/simulations.service";
import { DevSeedService } from "@/modules/transactions/dev-seed/dev-seed.service";
import { INVESTOR_QUESTIONNAIRE } from "@/shared/investor-profile";
import type { CreateSimulationRequest, DemoDataStatus } from "@/shared/schemas";
import { addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { generateDemoPortfolio } from "./demo-data.generator";

const {
  assetCatalog,
  bankAccounts,
  bankConnections,
  belongings,
  budgets,
  cardBills,
  goalPositions,
  goals,
  investmentMovements,
  investmentPositions,
  investorProfileAssessments,
  portfolioSnapshots,
  priceAlerts,
  referenceRates,
  simulations,
  subscriptions,
  transactions,
} = schema;

/** Provedor do banco falso do seed (o mesmo do `pnpm db:seed:dev`). */
const DEMO_PROVIDER = "dev_seed";

/** Arredonda um teto para baixo, em R$ 50. */
const roundLimit = (cents: number) => Math.max(Math.floor(cents / 5_000) * 5_000, 5_000);

/**
 * Dados de exemplo na conta de quem está logado, só no ambiente de teste (`ALLOW_DEMO_DATA`):
 * banco falso com conta corrente, poupança, cartão e 6 meses de lançamentos, carteira com
 * movimentações e um ano de histórico, bens, metas, tetos, alertas, simulações, perfil de
 * investidor (só se ainda não tiver) e taxas de referência (só se ainda não houver).
 *
 * Gravar de novo troca tudo: apaga antes o que a conta tem nessas áreas (o banco falso, as
 * posições manuais, bens, metas, simulações, tetos, alertas e o histórico do patrimônio). Nada
 * que veio do Open Finance é apagado.
 */
@Injectable()
export class DemoDataService {
  private readonly logger = new Logger(DemoDataService.name);

  constructor(
    private readonly config: AppConfig,
    private readonly serviceDb: ServiceDatabase,
    private readonly devSeed: DevSeedService,
    private readonly market: MarketService,
    private readonly simulationsService: SimulationsService,
    private readonly investorProfile: InvestorProfileService,
  ) {}

  get enabled(): boolean {
    return this.config.get("ALLOW_DEMO_DATA");
  }

  async status(userId: string): Promise<DemoDataStatus> {
    if (!this.enabled) return { available: false, seeded: false };
    return { available: true, seeded: await this.isSeeded(userId) };
  }

  async seed(userId: string, now = new Date()): Promise<DemoDataStatus> {
    this.assertEnabled();
    const today = dayKeyInSaoPaulo(now);
    const data = generateDemoPortfolio(today);

    await this.clearRows(userId);
    const banking = await this.devSeed.writeBanking(userId, now);
    const db = this.serviceDb.db;

    const positionIds = await db.transaction(async (tx) => {
      // Globais: só se ainda não existirem (a sincronização de verdade substitui depois).
      await tx
        .insert(referenceRates)
        .values(data.referenceRates.map((rate) => ({ ...rate, syncedAt: now })))
        .onConflictDoNothing();
      await tx
        .insert(assetCatalog)
        .values(data.catalog.map((entry) => ({ ...entry, lastSyncedAt: now })))
        .onConflictDoNothing();

      // Poupança, fatura aberta e faturas fechadas do cartão.
      await tx.insert(bankAccounts).values({
        userId,
        connectionId: banking.connectionId,
        providerAccountId: "dev-seed-savings",
        type: "savings",
        name: data.savings.name,
        institutionName: "Banco Dev",
        maskedNumber: data.savings.maskedNumber,
        balanceCents: data.savings.balanceCents,
        balanceUpdatedAt: now,
      });
      await this.writeCardBills(tx, userId, banking.accountIds.card, today);

      const positionIds = new Map<string, string>();
      for (const position of data.positions) {
        const [row] = await tx
          .insert(investmentPositions)
          .values({
            userId,
            assetClass: position.assetClass,
            instrumentType: position.instrumentType,
            name: position.name,
            symbol: position.symbol,
            risk: position.risk,
            quantity: position.quantity,
            averagePriceCents: position.averagePriceCents,
            costCents: position.costCents,
            manualValueCents: position.manualValueCents,
            manualValueDate: today,
            country: position.country,
            issuer: position.issuer,
            ratePct: position.ratePct,
            rateIndex: position.rateIndex,
            maturesOn: position.maturesOn,
            purchasedOn: position.purchasedOn,
            source: "manual",
          })
          .returning({ id: investmentPositions.id });
        positionIds.set(position.key, row!.id);
        await tx.insert(investmentMovements).values(
          position.movements.map((movement) => ({
            userId,
            positionId: row!.id,
            kind: "contribution",
            amountCents: movement.amountCents,
            quantity: movement.quantity,
            occurredOn: movement.occurredOn,
          })),
        );
      }

      await tx
        .insert(portfolioSnapshots)
        .values(data.snapshots.map((snapshot) => ({ userId, unvaluedPositions: 0, ...snapshot })));
      await tx.insert(belongings).values(data.belongings.map((item) => ({ userId, ...item })));

      // Tetos: a média dos 3 meses fechados de cada categoria (calculada dos lançamentos), com
      // uma folga diferente por categoria para haver teto perto do limite e teto folgado.
      const spent = await this.monthlySpending(tx, userId, today);
      const budgetRows = data.budgets.flatMap((rule) => {
        const average =
          rule.categoryId === null ? spent.total : spent.byCategory.get(rule.categoryId);
        if (!average) return [];
        return [
          { userId, categoryId: rule.categoryId, limitCents: roundLimit(average * rule.factor) },
        ];
      });
      if (budgetRows.length > 0) await tx.insert(budgets).values(budgetRows);

      return positionIds;
    });

    // Simulações pelo serviço: as premissas são resolvidas como numa simulação salva de verdade.
    const invested = data.positions.reduce((sum, item) => sum + item.manualValueCents, 0);
    const simulationIds = new Map<string, string>();
    for (const simulation of data.simulations) {
      const body: CreateSimulationRequest =
        simulation.kind === "retirement"
          ? {
              kind: "retirement",
              name: simulation.name,
              input: { ...simulation.input, incomeUntilAge: 90, initialCents: invested },
            }
          : simulation.kind === "goal"
            ? { kind: "goal", name: simulation.name, input: simulation.input }
            : { kind: "spending_cut", name: simulation.name, input: simulation.input };
      try {
        const saved = await this.simulationsService.create(userId, body, now);
        simulationIds.set(simulation.key, saved.id);
      } catch (error) {
        this.logger.warn({ err: error, kind: simulation.kind }, "simulação de exemplo recusada");
      }
    }

    await db.transaction(async (tx) => {
      for (const goal of data.goals) {
        const [row] = await tx
          .insert(goals)
          .values({
            userId,
            name: goal.name,
            targetCents: goal.targetCents,
            targetDate: goal.targetDate,
            simulationId: goal.simulation ? (simulationIds.get(goal.simulation) ?? null) : null,
            progressSource: goal.progress.source,
            currentAmountCents:
              goal.progress.source === "manual" ? goal.progress.currentCents : null,
            currentAmountDate: goal.progress.source === "manual" ? today : null,
          })
          .returning({ id: goals.id });
        if (goal.progress.source === "positions") {
          await tx.insert(goalPositions).values(
            goal.progress.positions.map((key) => ({
              userId,
              goalId: row!.id,
              positionId: positionIds.get(key)!,
            })),
          );
        }
      }

      // Alertas: alvo relativo ao preço de agora (cotação, ou o valor de reserva sem ela).
      const prices = await this.currentPrices(
        userId,
        data.priceAlerts.map((alert) => alert.symbol),
        now,
      );
      const fallback = new Map(
        data.positions
          .filter((position) => position.symbol)
          .map((position) => [
            position.symbol!,
            Math.round(position.manualValueCents / Number(position.quantity)),
          ]),
      );
      await tx.insert(priceAlerts).values(
        data.priceAlerts.map((alert) => ({
          userId,
          symbol: alert.symbol,
          direction: alert.direction,
          targetPriceCents: Math.round(
            (prices.get(alert.symbol) ?? fallback.get(alert.symbol)!) * alert.factor,
          ),
        })),
      );
    });

    if (!(await this.hasInvestorProfile(userId))) {
      await this.investorProfile.submit(userId, {
        questionnaireVersion: INVESTOR_QUESTIONNAIRE.version,
        answers: data.investorProfileAnswers,
      });
    }

    this.logger.log({ userId, transactions: banking.transactions }, "dados de exemplo gravados");
    return { available: true, seeded: true };
  }

  async clear(userId: string): Promise<DemoDataStatus> {
    this.assertEnabled();
    await this.clearRows(userId);
    return { available: true, seeded: false };
  }

  private assertEnabled(): void {
    if (!this.enabled) {
      throw AppException.forbidden("Os dados de exemplo só existem no ambiente de teste.");
    }
  }

  private async isSeeded(userId: string): Promise<boolean> {
    const [row] = await this.serviceDb.db
      .select({ id: bankConnections.id })
      .from(bankConnections)
      .where(and(eq(bankConnections.userId, userId), eq(bankConnections.provider, DEMO_PROVIDER)))
      .limit(1);
    return row !== undefined;
  }

  private async hasInvestorProfile(userId: string): Promise<boolean> {
    const [row] = await this.serviceDb.db
      .select({ id: investorProfileAssessments.id })
      .from(investorProfileAssessments)
      .where(eq(investorProfileAssessments.userId, userId))
      .limit(1);
    return row !== undefined;
  }

  /** Apaga o que os dados de exemplo ocupam. Nada do Open Finance (`malvo`) sai. */
  private async clearRows(userId: string): Promise<void> {
    await this.serviceDb.db.transaction(async (tx) => {
      // Conexão falsa: leva junto contas, lançamentos, faturas e compras fora do padrão.
      await tx
        .delete(bankConnections)
        .where(
          and(eq(bankConnections.userId, userId), eq(bankConnections.provider, DEMO_PROVIDER)),
        );
      await tx
        .delete(subscriptions)
        .where(and(eq(subscriptions.userId, userId), eq(subscriptions.source, "detected")));
      // Metas antes das posições (vínculos) e das simulações (origem).
      await tx.delete(goals).where(eq(goals.userId, userId));
      await tx.delete(simulations).where(eq(simulations.userId, userId));
      await tx
        .delete(investmentPositions)
        .where(
          and(eq(investmentPositions.userId, userId), eq(investmentPositions.source, "manual")),
        );
      await tx.delete(portfolioSnapshots).where(eq(portfolioSnapshots.userId, userId));
      await tx.delete(belongings).where(eq(belongings.userId, userId));
      await tx.delete(budgets).where(eq(budgets.userId, userId));
      await tx.delete(priceAlerts).where(eq(priceAlerts.userId, userId));
    });
  }

  /** Três faturas fechadas (meses anteriores) com o total das compras de cada mês no cartão. */
  private async writeCardBills(
    tx: Tx,
    userId: string,
    cardId: string,
    today: string,
  ): Promise<void> {
    const from = `${addMonthsToDayKey(today, -3).slice(0, 7)}-01`;
    const month = sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM')`;
    const rows = await tx
      .select({
        month,
        total: sql<string>`sum(case when ${transactions.direction} = 'debit' then ${transactions.amountCents} else -${transactions.amountCents} end)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.accountId, cardId),
          gte(transactions.occurredOn, from),
          sql`${transactions.kind} <> 'card_bill_payment'`,
          sql`${month} < ${today.slice(0, 7)}`,
        ),
      )
      .groupBy(month);
    const bills = rows
      .map((row) => ({ month: row.month, totalCents: Number(row.total) }))
      .filter((bill) => bill.totalCents > 0);
    if (bills.length > 0) {
      await tx.insert(cardBills).values(
        bills.map((bill) => ({
          userId,
          accountId: cardId,
          providerBillId: `dev-seed-bill-${bill.month}`,
          dueOn: `${addMonthsToDayKey(`${bill.month}-10`, 1)}`,
          totalCents: bill.totalCents,
          minimumPaymentCents: Math.round(bill.totalCents * 0.15),
          allowsInstallments: true,
          financeChargesCents: 0,
        })),
      );
    }
    const [card] = await tx
      .select({ balance: bankAccounts.balanceCents, limit: bankAccounts.creditLimitCents })
      .from(bankAccounts)
      .where(eq(bankAccounts.id, cardId));
    const open = Math.max(card?.balance ?? 0, 0);
    await tx
      .update(bankAccounts)
      .set({
        availableCreditCents: Math.max((card?.limit ?? 0) - open, 0),
        minimumPaymentCents: Math.round(open * 0.15),
        billClosesOn: `${today.slice(0, 7)}-28`,
        billDueOn: `${addMonthsToDayKey(`${today.slice(0, 7)}-10`, 1)}`,
        cardBrand: "MASTERCARD",
        cardLevel: "GOLD",
      })
      .where(eq(bankAccounts.id, cardId));
  }

  /** Gasto médio por mês nos 3 meses fechados: total e por categoria de cima. */
  private async monthlySpending(
    tx: Tx,
    userId: string,
    today: string,
  ): Promise<{ total: number; byCategory: Map<string, number> }> {
    const from = `${addMonthsToDayKey(today, -3).slice(0, 7)}-01`;
    const until = `${today.slice(0, 7)}-01`;
    const top = sql<string>`coalesce(${schema.categories.parentId}, ${schema.categories.id})`;
    const rows = await tx
      .select({ category: top, total: sql<string>`sum(${transactions.amountCents})` })
      .from(transactions)
      .innerJoin(schema.categories, eq(schema.categories.id, transactions.categoryId))
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.direction, "debit"),
          inArray(transactions.kind, ["purchase", "fee", "other"]),
          isNotNull(transactions.categoryId),
          gte(transactions.occurredOn, from),
          sql`${transactions.occurredOn} < ${until}`,
          eq(schema.categories.kind, "expense"),
        ),
      )
      .groupBy(top);
    const byCategory = new Map(rows.map((row) => [row.category, Number(row.total) / 3]));
    const total = [...byCategory.values()].reduce((sum, value) => sum + value, 0);
    return { total, byCategory };
  }

  /** Preço de agora pela cotação; sem cotação (serviço fora), fica de fora do mapa. */
  private async currentPrices(
    userId: string,
    symbols: string[],
    now: Date,
  ): Promise<Map<string, number>> {
    try {
      const { data } = await this.market.getQuotes(userId, symbols, now);
      return new Map(
        data.flatMap((quote) =>
          quote.priceCents === null ? [] : [[quote.symbol, quote.priceCents] as const],
        ),
      );
    } catch {
      return new Map();
    }
  }
}
