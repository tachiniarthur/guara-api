import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { AppException } from "@/common/errors";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { RETURN_BY_HORIZON } from "@/config/simulations.config";
import { Database } from "@/infra/database";
import { InsightsService } from "@/modules/insights/insights.service";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { MarketService } from "@/modules/market/market.service";
import { SubscriptionsService } from "@/modules/subscriptions/subscriptions.service";
import { addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import type {
  CreateSimulationRequest,
  GoalResolvedInput,
  ResolvedAssumptionsView,
  RetirementResolvedInput,
  RunSimulationRequest,
  SavedSimulation,
  SimulationDefaultsResponse,
  SimulationListResponse,
  SimulationRun,
  SpendingCutResolvedInput,
  SpendingSuggestionsResponse,
} from "@/shared/schemas";
import {
  type Assumptions,
  type GoalSuggestion,
  MAX_SIMULATION_MONTHS,
  type ReferenceRate,
  type ReferenceRateSeries,
  SIMULATION_DISCLAIMER,
  SPENDING_CUT_SOURCE_NOTE,
  type SimulationKind,
  SimulationRangeError,
  annualRealReturnPct,
  assumptionsSummary,
  goalSummary,
  horizonMonths,
  inflationReason,
  monthlyRates,
  nominalFromRealPct,
  referenceRateView,
  resolveAssumptions,
  retirementSummary,
  returnReason,
  simulateGoal,
  simulateRetirement,
  simulateSpendingCut,
  spendingCutSourceNote,
  spendingCutSummary,
} from "@/shared/simulations";
import { type SimulationRow, SimulationsRepository } from "./simulations.repository";

/**
 * Premissas gravadas com a simulação: os valores usados, de onde vieram e a regra de prazo da
 * época (simulações de antes da regra não têm os dois últimos campos: valem os de hoje).
 */
const storedAssumptionsSchema = z.object({
  annualReturnPct: z.string(),
  annualInflationPct: z.string(),
  annualReturnSource: z.enum(["user", "cdi", "long_term_real"]),
  annualInflationSource: z.enum(["user", "ipca_12m"]),
  annualReturnReferenceDate: z.string().nullable(),
  annualInflationReferenceDate: z.string().nullable(),
  shortHorizonMaxMonths: z.number().int().default(RETURN_BY_HORIZON.shortHorizonMaxMonths),
  longTermRealReturnPct: z.string().nullable().default(null),
});
type StoredAssumptions = z.output<typeof storedAssumptionsSchema>;

/** Categorias e assinaturas sugeridas no modo de corte. PROVISÓRIO. */
const SPENDING_SUGGESTIONS = 5;
/** Meses completos na média da categoria. PROVISÓRIO. */
const AVERAGE_MONTHS = 3;

const storedInputSchemas = {
  retirement: z.object({
    currentAge: z.number().int(),
    retirementAge: z.number().int(),
    incomeUntilAge: z.number().int(),
    initialCents: z.number().int(),
    initialSource: z.enum(["user", "portfolio"]),
    monthlyContributionCents: z.number().int(),
    desiredMonthlyIncomeCents: z.number().int().nullable(),
  }),
  goal: z.object({
    targetCents: z.number().int(),
    months: z.number().int(),
    initialCents: z.number().int(),
    monthlyContributionCents: z.number().int().nullable(),
  }),
  spending_cut: z.object({
    monthlyAmountCents: z.number().int(),
    months: z.number().int(),
    description: z.string().nullable(),
    // Simulações salvas antes da E16 não têm origem.
    source: z
      .object({ type: z.enum(["category", "subscription"]), id: z.string(), label: z.string() })
      .nullable()
      .default(null),
  }),
} satisfies Record<SimulationKind, z.ZodType>;

type ResolvedRun =
  | { kind: "retirement"; input: RetirementResolvedInput }
  | { kind: "goal"; input: GoalResolvedInput }
  | { kind: "spending_cut"; input: SpendingCutResolvedInput };

type Rates = Partial<Record<ReferenceRateSeries, ReferenceRate>>;

const MISSING_RATE: Record<keyof Assumptions, string> = {
  annualReturnPct:
    "A taxa padrão de rentabilidade (CDI) ainda não está disponível. Informe a rentabilidade " +
    "esperada em annualReturnPct.",
  annualInflationPct:
    "A taxa padrão de inflação (IPCA) ainda não está disponível. Informe a inflação esperada " +
    "em annualInflationPct.",
};

function assumptionsView(stored: StoredAssumptions, horizon: number): ResolvedAssumptionsView {
  const real = annualRealReturnPct(stored);
  return {
    ...stored,
    annualRealReturnPct: real,
    horizonMonths: horizon,
    annualReturnReason: returnReason({
      source: stored.annualReturnSource,
      horizonMonths: horizon,
      annualReturnPct: stored.annualReturnPct,
      annualInflationPct: stored.annualInflationPct,
      config: {
        shortHorizonMaxMonths: stored.shortHorizonMaxMonths,
        longTermRealReturnPct:
          stored.longTermRealReturnPct ?? RETURN_BY_HORIZON.longTermRealReturnPct,
      },
    }),
    annualInflationReason: inflationReason(stored.annualInflationSource),
    summary: assumptionsSummary(stored, real),
  };
}

/** Faz a conta. Resultado acima do limite vira `VALIDATION_ERROR`, não 500. */
function compute(run: ResolvedRun, stored: StoredAssumptions): SimulationRun {
  const rates = monthlyRates(stored);
  const common = {
    assumptions: assumptionsView(stored, horizonMonths(run)),
    disclaimer: SIMULATION_DISCLAIMER,
  };
  try {
    switch (run.kind) {
      case "retirement": {
        const result = simulateRetirement(run.input, rates);
        return {
          kind: run.kind,
          input: run.input,
          result,
          ...common,
          summary: retirementSummary(run.input, result),
        };
      }
      case "goal": {
        const result = simulateGoal(run.input, rates);
        return {
          kind: run.kind,
          input: run.input,
          result,
          ...common,
          summary: goalSummary(result),
        };
      }
      case "spending_cut": {
        const result = simulateSpendingCut(run.input, rates);
        return {
          kind: run.kind,
          input: run.input,
          result,
          ...common,
          summary: spendingCutSummary(result),
          sourceNote: run.input.source
            ? spendingCutSourceNote(run.input.source)
            : SPENDING_CUT_SOURCE_NOTE,
        };
      }
    }
  } catch (error) {
    if (!(error instanceof SimulationRangeError)) throw error;
    throw AppException.validation(
      "O resultado passa do limite de R$ 90 trilhões. Revise os valores, o prazo ou as taxas.",
      [{ path: "input", code: "custom", message: "resultado acima do limite" }],
    );
  }
}

/**
 * Simulador: aposentadoria, objetivo com valor e prazo e cortar um gasto. Premissas padrão
 * das taxas do Banco Central (salvas pelo worker) e da regra de prazo de `RETURN_BY_HORIZON`,
 * editáveis. Valores nominais e de hoje lado a lado, sempre como estimativa.
 */
@Injectable()
export class SimulationsService {
  constructor(
    private readonly database: Database,
    private readonly repository: SimulationsRepository,
    private readonly market: MarketService,
    private readonly investments: InvestmentsService,
    private readonly insights: InsightsService,
    private readonly subscriptions: SubscriptionsService,
    private readonly plans: PlanLimitsService,
  ) {}

  async defaults(userId: string, now = new Date()): Promise<SimulationDefaultsResponse> {
    const [rates, valuation] = await Promise.all([
      this.market.referenceRates(userId),
      this.investments.investedValue(userId, now),
    ]);
    const { assumptions } = resolveAssumptions(
      undefined,
      rates,
      RETURN_BY_HORIZON.shortHorizonMaxMonths,
      RETURN_BY_HORIZON,
    );
    const inflation = referenceRateView(rates.ipca_12m, now).pct;
    return {
      assumptions: {
        annualReturnPct: assumptions?.annualReturnPct ?? referenceRateView(rates.cdi, now).pct,
        annualInflationPct: assumptions?.annualInflationPct ?? inflation,
        annualRealReturnPct: assumptions && annualRealReturnPct(assumptions),
      },
      returnByHorizon: {
        shortHorizonMaxMonths: RETURN_BY_HORIZON.shortHorizonMaxMonths,
        longTermRealReturnPct: RETURN_BY_HORIZON.longTermRealReturnPct,
        longTermAnnualReturnPct:
          inflation && nominalFromRealPct(RETURN_BY_HORIZON.longTermRealReturnPct, inflation),
      },
      referenceRates: {
        cdi: referenceRateView(rates.cdi, now),
        selicTarget: referenceRateView(rates.selic_target, now),
        ipca12m: referenceRateView(rates.ipca_12m, now),
      },
      portfolio: {
        investedCents: valuation.valueCents,
        unvaluedPositions: valuation.unvaluedPositions,
      },
      maxMonths: MAX_SIMULATION_MONTHS,
      disclaimer: SIMULATION_DISCLAIMER,
    };
  }

  /** Calcula sem salvar. Conta no limite de simulações do mês do plano (Básico: 1). */
  async run(userId: string, body: RunSimulationRequest, now = new Date()): Promise<SimulationRun> {
    const { run, assumptions } = await this.resolve(userId, body, now);
    const result = compute(run, assumptions);
    // Conta depois de calcular: entrada inválida não gasta a simulação do mês.
    await this.plans.consume(userId, PlanFeature.SIMULATION_RUNS, now);
    return result;
  }

  async create(
    userId: string,
    body: CreateSimulationRequest,
    now = new Date(),
  ): Promise<SavedSimulation> {
    const { run, assumptions } = await this.resolve(userId, body, now);
    // Calcula antes de gravar: entrada fora do limite não vira simulação salva.
    compute(run, assumptions);
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.insert(tx, userId, {
        kind: run.kind,
        name: body.name,
        input: run.input,
        assumptions,
      }),
    );
    return toSaved(row);
  }

  async list(userId: string): Promise<SimulationListResponse> {
    const rows = await this.database.withUser(userId, (tx) => this.repository.list(tx, userId));
    return { data: rows.map(toSaved) };
  }

  async get(userId: string, id: string): Promise<SavedSimulation> {
    return toSaved(await this.findRow(userId, id));
  }

  async rename(userId: string, id: string, name: string): Promise<SavedSimulation> {
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.rename(tx, userId, id, name),
    );
    if (!row) throw AppException.notFound("Simulação não encontrada.");
    return toSaved(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    const removed = await this.database.withUser(userId, (tx) =>
      this.repository.remove(tx, userId, id),
    );
    if (!removed) throw AppException.notFound("Simulação não encontrada.");
  }

  /**
   * Nome, alvo sugerido e inflação das premissas salvas de uma simulação, para criar a meta;
   * `null` se não existe.
   */
  async goalSuggestion(
    userId: string,
    id: string,
  ): Promise<{ name: string; suggestion: GoalSuggestion; annualInflationPct: string } | null> {
    const row = await this.database.withUser(userId, (tx) => this.repository.find(tx, userId, id));
    if (!row) return null;
    const saved = toSaved(row);
    return {
      name: saved.name,
      suggestion: saved.result.goalSuggestion,
      annualInflationPct: saved.assumptions.annualInflationPct,
    };
  }

  /**
   * Taxas salvas do Banco Central, para as metas resolverem as premissas padrão de cada uma
   * pelo prazo (`defaultAssumptionsFor`) com uma leitura só.
   */
  async referenceRates(userId: string): Promise<Rates> {
    return this.market.referenceRates(userId);
  }

  /** Premissas padrão para um prazo (regra de `RETURN_BY_HORIZON`); `null` se falta taxa. */
  defaultAssumptionsFor(
    rates: Rates,
    months: number,
  ): (Assumptions & { annualReturnSource: "cdi" | "long_term_real"; reason: string }) | null {
    const resolved = resolveAssumptions(undefined, rates, months, RETURN_BY_HORIZON);
    if (!resolved.assumptions) return null;
    const source = resolved.sources.annualReturn as "cdi" | "long_term_real";
    return {
      ...resolved.assumptions,
      annualReturnSource: source,
      reason: returnReason({
        source,
        horizonMonths: months,
        ...resolved.assumptions,
        config: RETURN_BY_HORIZON,
      }),
    };
  }

  private async findRow(userId: string, id: string): Promise<SimulationRow> {
    const row = await this.database.withUser(userId, (tx) => this.repository.find(tx, userId, id));
    if (!row) throw AppException.notFound("Simulação não encontrada.");
    return row;
  }

  private async resolve(
    userId: string,
    body: RunSimulationRequest,
    now: Date,
  ): Promise<{ run: ResolvedRun; assumptions: StoredAssumptions }> {
    const [rates, run] = await Promise.all([
      this.market.referenceRates(userId),
      this.resolveInput(userId, body, now),
    ]);
    const resolved = resolveAssumptions(
      body.assumptions,
      rates,
      horizonMonths(run),
      RETURN_BY_HORIZON,
    );
    if (!resolved.assumptions) {
      const issues = resolved.missing.map((field) => ({
        path: `assumptions.${field}`,
        code: "custom",
        message: MISSING_RATE[field],
      }));
      throw AppException.validation(issues[0]!.message, issues);
    }
    const assumptions: StoredAssumptions = {
      ...resolved.assumptions,
      annualReturnSource: resolved.sources.annualReturn,
      annualInflationSource: resolved.sources.annualInflation,
      annualReturnReferenceDate:
        resolved.sources.annualReturn === "cdi" ? (rates.cdi?.referenceDate ?? null) : null,
      annualInflationReferenceDate:
        resolved.sources.annualInflation === "ipca_12m"
          ? (rates.ipca_12m?.referenceDate ?? null)
          : null,
      shortHorizonMaxMonths: RETURN_BY_HORIZON.shortHorizonMaxMonths,
      longTermRealReturnPct:
        resolved.sources.annualReturn === "long_term_real"
          ? RETURN_BY_HORIZON.longTermRealReturnPct
          : null,
    };
    return { run, assumptions };
  }

  /**
   * Sugestões do modo "cortar um gasto" (E16): as maiores categorias pela média dos 3 meses
   * anteriores e as assinaturas ativas. Sem conta conectada, listas vazias.
   */
  async spendingSuggestions(
    userId: string,
    now = new Date(),
  ): Promise<SpendingSuggestionsResponse> {
    const averages = await this.categoryAverages(userId, now);
    const subscriptions = await this.subscriptions.list(userId, { status: "active" }, now);
    return {
      hasAccounts: averages !== null,
      categories: (averages ?? [])
        .filter((item) => item.monthlyAverageCents > 0)
        .slice(0, SPENDING_SUGGESTIONS),
      subscriptions: subscriptions.data
        .map((item) => ({
          subscriptionId: item.id,
          name: item.name,
          monthlyAmountCents: item.monthlyAmountCents,
        }))
        .sort((a, b) => b.monthlyAmountCents - a.monthlyAmountCents)
        .slice(0, SPENDING_SUGGESTIONS),
    };
  }

  /**
   * Média por mês de cada categoria nos 3 meses completos antes do atual, da maior à menor.
   * `null` sem conta conectada.
   */
  private async categoryAverages(
    userId: string,
    now: Date,
  ): Promise<Array<{ categoryId: string; name: string; monthlyAverageCents: number }> | null> {
    const firstOfMonth = `${dayKeyInSaoPaulo(now).slice(0, 7)}-01`;
    const totals = new Map<string, { name: string; cents: number }>();
    for (let back = AVERAGE_MONTHS; back >= 1; back -= 1) {
      const month = addMonthsToDayKey(firstOfMonth, -back).slice(0, 7);
      const summary = await this.insights.spending(userId, month, now);
      if (!summary.hasAccounts) return null;
      for (const category of summary.categories) {
        if (!category.categoryId) continue;
        const total = totals.get(category.categoryId) ?? { name: category.name, cents: 0 };
        total.cents += category.spentCents;
        totals.set(category.categoryId, total);
      }
    }
    return [...totals.entries()]
      .map(([categoryId, total]) => ({
        categoryId,
        name: total.name,
        monthlyAverageCents: Math.round(total.cents / AVERAGE_MONTHS),
      }))
      .sort((a, b) => b.monthlyAverageCents - a.monthlyAverageCents);
  }

  /** Valor do corte: o informado ou o da origem (média da categoria ou assinatura). */
  private async resolveSpendingCut(
    userId: string,
    input: Extract<RunSimulationRequest, { kind: "spending_cut" }>["input"],
    now: Date,
  ): Promise<SpendingCutResolvedInput> {
    const invalid = (message: string) =>
      AppException.validation(message, [{ path: "input", code: "custom", message }]);
    if (input.monthlyAmountCents !== undefined && input.source) {
      throw invalid("Informe o valor ou a origem do gasto, não os dois.");
    }
    if (input.monthlyAmountCents !== undefined) {
      return {
        monthlyAmountCents: input.monthlyAmountCents,
        months: input.months,
        description: input.description ?? null,
        source: null,
      };
    }
    if (!input.source) throw invalid("Informe o valor por mês ou de onde ele vem.");

    if (input.source.type === "subscription") {
      const { subscriptionId } = input.source;
      const list = await this.subscriptions.list(userId, {}, now);
      const subscription = list.data.find((item) => item.id === subscriptionId);
      if (!subscription) throw AppException.notFound("Não encontramos essa assinatura.");
      return {
        monthlyAmountCents: subscription.monthlyAmountCents,
        months: input.months,
        description: input.description ?? subscription.name,
        source: { type: "subscription", id: subscription.id, label: subscription.name },
      };
    }
    const { categoryId } = input.source;
    const averages = await this.categoryAverages(userId, now);
    if (!averages) throw invalid("Conecte um banco para usar os seus gastos no simulador.");
    const category = averages.find((item) => item.categoryId === categoryId);
    if (!category || category.monthlyAverageCents <= 0) {
      throw invalid("Não há gasto nessa categoria nos últimos 3 meses.");
    }
    return {
      monthlyAmountCents: category.monthlyAverageCents,
      months: input.months,
      description: input.description ?? category.name,
      source: { type: "category", id: category.categoryId, label: category.name },
    };
  }

  private async resolveInput(
    userId: string,
    body: RunSimulationRequest,
    now: Date,
  ): Promise<ResolvedRun> {
    switch (body.kind) {
      case "retirement": {
        const { initialCents, desiredMonthlyIncomeCents, ...rest } = body.input;
        const fromPortfolio = initialCents === undefined;
        return {
          kind: "retirement",
          input: {
            ...rest,
            initialCents: fromPortfolio
              ? (await this.investments.investedValue(userId, now)).valueCents
              : initialCents,
            initialSource: fromPortfolio ? "portfolio" : "user",
            desiredMonthlyIncomeCents: desiredMonthlyIncomeCents ?? null,
          },
        };
      }
      case "goal":
        return {
          kind: "goal",
          input: {
            ...body.input,
            monthlyContributionCents: body.input.monthlyContributionCents ?? null,
          },
        };
      case "spending_cut":
        return {
          kind: "spending_cut",
          input: await this.resolveSpendingCut(userId, body.input, now),
        };
    }
  }
}

function toSaved(row: SimulationRow): SavedSimulation {
  const kind = row.kind as SimulationKind;
  const run = { kind, input: storedInputSchemas[kind].parse(row.input) } as ResolvedRun;
  const computed = compute(run, storedAssumptionsSchema.parse(row.assumptions));
  return {
    ...computed,
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
