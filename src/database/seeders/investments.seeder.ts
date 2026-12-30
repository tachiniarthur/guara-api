import { schema } from "@/infra/database";
import type { Seeder } from "./seeder";

const { investmentMovements, investmentPositions, portfolioSnapshots } = schema;

/**
 * Carteira manual sorteada (Tesouro, CDB, LCI/LCA, debênture, fundos, previdência, ações, FIIs,
 * ETFs e BDRs), com aportes e alguns resgates, e dois anos de fotos diárias do patrimônio (até ontem; a de hoje é do job `snapshot-portfolio`).
 * Ativos com ticker levam um valor informado de reserva: com cotação, vale a cotação.
 */
export const InvestmentsSeeder: Seeder = {
  name: "InvestmentsSeeder",
  async run({ db, userId, today, data: { portfolio }, log }) {
    // As posições existem desde a primeira foto; só as cadastradas depois não contam na variação.
    const firstDay = portfolio.snapshots[0]?.snapshotDate ?? today;
    const createdAt = new Date(`${firstDay}T12:00:00Z`);
    for (const position of portfolio.positions) {
      const [row] = await db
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
          createdAt,
        })
        .returning({ id: investmentPositions.id });
      await db.insert(investmentMovements).values(
        position.movements.map((movement) => ({
          userId,
          positionId: row!.id,
          kind: movement.kind,
          amountCents: movement.amountCents,
          quantity: movement.quantity,
          occurredOn: movement.occurredOn,
        })),
      );
    }
    if (portfolio.snapshots.length > 0) {
      await db
        .insert(portfolioSnapshots)
        .values(
          portfolio.snapshots.map((snapshot) => ({ userId, unvaluedPositions: 0, ...snapshot })),
        )
        .onConflictDoNothing();
    }
    log(
      `${portfolio.positions.length} posições e ${portfolio.snapshots.length} fotos do patrimônio`,
    );
  },
};
