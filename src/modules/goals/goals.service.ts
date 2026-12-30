import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { Database, type DbExecutor, isUniqueViolation } from "@/infra/database";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { SimulationsService } from "@/modules/simulations/simulations.service";
import { addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import type { PortfolioValuation } from "@/shared/portfolio";
import type {
  CreateGoalRequest,
  Goal,
  GoalListResponse,
  UpdateGoalRequest,
} from "@/shared/schemas";
import {
  type GoalProgress,
  type GoalProgressInput,
  type GoalTargetConversion,
  MAX_SIMULATION_MONTHS,
  SIMULATION_DISCLAIMER,
  SimulationRangeError,
  goalProgress,
  goalTargetFromSimulation,
  monthlyRates,
  wholeMonthsBetween,
} from "@/shared/simulations";
import {
  type GoalPatch,
  type GoalRow,
  type GoalWithPositions,
  GoalsRepository,
} from "./goals.repository";

/** O que o cálculo do progresso precisa, carregado uma vez por requisição. */
interface ProgressContext {
  today: string;
  /** Premissas padrão para um prazo (a rentabilidade padrão depende dele). */
  assumptionsFor: (months: number) => ReturnType<SimulationsService["defaultAssumptionsFor"]>;
  /** Só carregada quando alguma meta usa posições. */
  valuation: PortfolioValuation | null;
}

interface GoalTarget {
  name: string;
  targetCents: number;
  targetDate: string;
  /** Só quando o valor veio da simulação. */
  targetConversion: GoalTargetConversion | null;
}

const POSITION_UNIQUE = "goal_positions_position_id_key";

const positionTaken = (positionIds: string[]) =>
  AppException.conflict("Uma posição só conta para uma meta. Tire-a da outra meta antes.", {
    positionIds,
  });

/**
 * Metas: um valor nominal até uma data, com vínculo opcional com a simulação que a originou.
 * Progresso pelo valor informado (`manual`) ou pela soma do valor atual das posições
 * vinculadas (`positions`); alvo de hoje e aporte estimado pelas premissas padrão do prazo
 * que falta. Vinda de simulação, a meta converte o alvo dela (em reais de hoje) para o valor
 * nominal na data, pela inflação das premissas salvas, e guarda a conversão.
 */
@Injectable()
export class GoalsService {
  constructor(
    private readonly database: Database,
    private readonly repository: GoalsRepository,
    private readonly simulations: SimulationsService,
    private readonly investments: InvestmentsService,
    private readonly plans: PlanLimitsService,
  ) {}

  async list(userId: string, now = new Date()): Promise<GoalListResponse> {
    const rows = await this.database.withUser(userId, (tx) => this.repository.list(tx, userId));
    const context = await this.context(userId, rows, now);
    return { data: rows.map((row) => toGoal(row, context)) };
  }

  async get(userId: string, id: string, now = new Date()): Promise<Goal> {
    const row = await this.findRow(userId, id);
    return toGoal(row, await this.context(userId, [row], now));
  }

  async create(userId: string, body: CreateGoalRequest, now = new Date()): Promise<Goal> {
    const today = dayKeyInSaoPaulo(now);
    const { name, targetCents, targetDate, targetConversion } = await this.resolveTarget(
      userId,
      body,
      today,
    );
    assertTargetDate(targetDate, today);

    const positionIds = body.positionIds ?? [];
    assertSourceFields(body.progressSource, body.currentAmountCents, positionIds);
    await this.assertOwnPositions(userId, positionIds);
    const plan = await this.plans.check(userId, PlanFeature.GOALS);
    if (!plan.allowed) throw AppException.planLimitReached(PlanFeature.GOALS);

    const goalId = await this.mapPositionConflict(positionIds, () =>
      this.database.withUser(userId, async (tx) => {
        if (plan.limit !== null) {
          await this.repository.lockUserGoals(tx, userId);
          if ((await this.repository.count(tx, userId)) >= plan.limit) {
            throw AppException.planLimitReached(PlanFeature.GOALS, plan.limit);
          }
        }
        await this.assertPositionsFree(tx, userId, null, positionIds);
        const row = await this.repository.insert(tx, userId, {
          name,
          targetCents,
          targetDate,
          simulationId: body.simulationId ?? null,
          progressSource: body.progressSource,
          currentAmountCents: body.currentAmountCents ?? null,
          currentAmountDate: body.currentAmountCents === undefined ? null : today,
          targetConversion,
        });
        await this.repository.replacePositions(tx, userId, row.id, positionIds);
        return row.id;
      }),
    );
    return this.get(userId, goalId, now);
  }

  async update(
    userId: string,
    id: string,
    body: UpdateGoalRequest,
    now = new Date(),
  ): Promise<Goal> {
    const today = dayKeyInSaoPaulo(now);
    const existing = await this.findRow(userId, id);
    const source = body.progressSource ?? (existing.progressSource as Goal["progressSource"]);
    if (body.targetDate !== undefined) assertTargetDate(body.targetDate, today);
    assertSourceFields(source, body.currentAmountCents ?? undefined, body.positionIds ?? []);
    if (body.positionIds) await this.assertOwnPositions(userId, body.positionIds);

    const patch: GoalPatch = {
      name: body.name,
      targetCents: body.targetCents,
      targetDate: body.targetDate,
      // Sempre presente: o `set` do drizzle não aceita patch vazio (ex.: só `positionIds`).
      progressSource: source,
    };
    // A conversão da simulação só descreve o alvo enquanto valor e data são os dela.
    if (body.targetCents !== undefined || body.targetDate !== undefined) {
      patch.targetConversion = null;
    }
    if (source === "positions") {
      // O valor informado só vale no progresso manual.
      patch.currentAmountCents = null;
      patch.currentAmountDate = null;
    } else if (body.currentAmountCents !== undefined) {
      patch.currentAmountCents = body.currentAmountCents;
      patch.currentAmountDate = body.currentAmountCents === null ? null : today;
    }
    // No manual, as posições deixam de contar.
    const positionIds = source === "manual" ? [] : body.positionIds;

    await this.mapPositionConflict(positionIds ?? [], () =>
      this.database.withUser(userId, async (tx) => {
        const row = await this.repository.update(tx, userId, id, patch);
        if (!row) throw AppException.notFound("Meta não encontrada.");
        if (positionIds) {
          await this.assertPositionsFree(tx, userId, id, positionIds);
          await this.repository.replacePositions(tx, userId, id, positionIds);
        }
      }),
    );
    return this.get(userId, id, now);
  }

  async remove(userId: string, id: string): Promise<void> {
    const removed = await this.database.withUser(userId, (tx) =>
      this.repository.remove(tx, userId, id),
    );
    if (!removed) throw AppException.notFound("Meta não encontrada.");
  }

  private async findRow(userId: string, id: string): Promise<GoalWithPositions> {
    const row = await this.database.withUser(userId, (tx) => this.repository.find(tx, userId, id));
    if (!row) throw AppException.notFound("Meta não encontrada.");
    return row;
  }

  private async context(userId: string, rows: GoalRow[], now: Date): Promise<ProgressContext> {
    const needsValuation = rows.some((row) => row.progressSource === "positions");
    const [rates, valuation] = await Promise.all([
      this.simulations.referenceRates(userId),
      needsValuation ? this.investments.investedValue(userId, now) : null,
    ]);
    return {
      today: dayKeyInSaoPaulo(now),
      assumptionsFor: (months) => this.simulations.defaultAssumptionsFor(rates, months),
      valuation,
    };
  }

  /** Nome, valor e data da meta: os informados e, no que faltar, os da simulação de origem. */
  private async resolveTarget(
    userId: string,
    body: CreateGoalRequest,
    today: string,
  ): Promise<GoalTarget> {
    const { name, targetCents, targetDate, simulationId } = body;
    if (!simulationId) return assertComplete({ name, targetCents, targetDate });

    const simulation = await this.simulations.goalSuggestion(userId, simulationId);
    if (!simulation) throw AppException.invalidField("simulationId", "Simulação não encontrada.");
    const resolvedDate = targetDate ?? addMonthsToDayKey(today, simulation.suggestion.months);
    // O alvo da simulação é em reais de hoje; a meta guarda o nominal na data dela.
    const targetConversion =
      targetCents === undefined
        ? goalTargetFromSimulation({
            targetTodayCents: simulation.suggestion.targetTodayCents,
            annualInflationPct: simulation.annualInflationPct,
            months: wholeMonthsBetween(today, resolvedDate),
          })
        : null;
    return assertComplete({
      name: name ?? simulation.name,
      targetCents: targetCents ?? targetConversion?.targetNominalCents,
      targetDate: resolvedDate,
      targetConversion,
    });
  }

  private async assertOwnPositions(userId: string, positionIds: string[]): Promise<void> {
    const own = await this.investments.ownPositionIds(userId, positionIds);
    const issues = positionIds.flatMap((positionId, index) =>
      own.has(positionId)
        ? []
        : [
            {
              path: `positionIds.${index}`,
              code: "custom",
              message: "Essa posição não está na sua carteira.",
            },
          ],
    );
    if (issues.length > 0) {
      throw AppException.validation("Alguma posição não foi encontrada na sua carteira.", issues);
    }
  }

  private async assertPositionsFree(
    tx: DbExecutor,
    userId: string,
    goalId: string | null,
    positionIds: string[],
  ): Promise<void> {
    const taken = await this.repository.positionsInOtherGoals(tx, userId, goalId, positionIds);
    if (taken.length > 0) throw positionTaken(taken);
  }

  /** A checagem prévia dá a mensagem; a unique do banco cobre a corrida entre duas metas. */
  private async mapPositionConflict<T>(positionIds: string[], work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isUniqueViolation(error, POSITION_UNIQUE)) throw positionTaken(positionIds);
      throw error;
    }
  }
}

function assertComplete({
  name,
  targetCents,
  targetDate,
  targetConversion = null,
}: Partial<GoalTarget>): GoalTarget {
  if (!name || !targetCents || !targetDate) {
    throw AppException.invalidField(
      "targetCents",
      "A simulação não tem um alvo para virar meta. Informe o valor em targetCents.",
    );
  }
  return { name, targetCents, targetDate, targetConversion };
}

function assertTargetDate(targetDate: string, today: string): void {
  if (targetDate < today) {
    throw AppException.invalidField(
      "targetDate",
      "A data da meta já passou. Escolha hoje ou uma data futura.",
    );
  }
  if (wholeMonthsBetween(today, targetDate) > MAX_SIMULATION_MONTHS) {
    throw AppException.invalidField(
      "targetDate",
      `Escolha uma data em até ${MAX_SIMULATION_MONTHS / 12} anos.`,
    );
  }
}

function assertSourceFields(
  source: Goal["progressSource"],
  currentAmountCents: number | undefined,
  positionIds: string[],
): void {
  if (source === "manual" && positionIds.length > 0) {
    throw AppException.invalidField(
      "positionIds",
      "Posições só contam com progressSource=positions. Mude a origem do progresso.",
    );
  }
  if (source === "positions" && currentAmountCents !== undefined) {
    throw AppException.invalidField(
      "currentAmountCents",
      "Com progressSource=positions o valor vem das posições; não informe currentAmountCents.",
    );
  }
}

function currentFromPositions(
  row: GoalWithPositions,
  valuation: PortfolioValuation | null,
): { currentCents: number | null; unvaluedPositions: number } {
  const values = new Map(valuation?.positions.map((p) => [p.id, p.valueCents]) ?? []);
  let sum = 0;
  let valued = 0;
  for (const positionId of row.positionIds) {
    const value = values.get(positionId) ?? null;
    if (value === null) continue;
    sum += value;
    valued += 1;
  }
  return {
    currentCents: valued > 0 ? sum : null,
    unvaluedPositions: row.positionIds.length - valued,
  };
}

/**
 * Meta gravada com um prazo que estoura o cálculo: sem a estimativa, em vez de um erro que
 * derrubaria a lista e impediria a pessoa de corrigir ou apagar a meta.
 */
function progressOrBasic(input: GoalProgressInput): GoalProgress {
  try {
    return goalProgress(input);
  } catch (error) {
    if (!(error instanceof SimulationRangeError)) throw error;
    return goalProgress({ ...input, rates: null });
  }
}

function toGoal(row: GoalWithPositions, context: ProgressContext): Goal {
  const fromPositions =
    row.progressSource === "positions"
      ? currentFromPositions(row, context.valuation)
      : { currentCents: row.currentAmountCents, unvaluedPositions: 0 };
  const assumptions = context.assumptionsFor(wholeMonthsBetween(context.today, row.targetDate));
  const progress = progressOrBasic({
    targetCents: row.targetCents,
    targetDate: row.targetDate,
    today: context.today,
    currentCents: fromPositions.currentCents,
    rates: assumptions && monthlyRates(assumptions),
  });
  return {
    id: row.id,
    name: row.name,
    targetCents: row.targetCents,
    targetDate: row.targetDate,
    targetTodayCents: progress.targetTodayCents,
    simulationId: row.simulationId,
    progressSource: row.progressSource as Goal["progressSource"],
    currentAmountCents: row.currentAmountCents,
    currentAmountDate: row.currentAmountDate,
    positionIds: row.positionIds,
    progress: {
      currentCents: progress.currentCents,
      pct: progress.pct,
      remainingCents: progress.remainingCents,
      achieved: progress.achieved,
      monthsLeft: progress.monthsLeft,
      unvaluedPositions: fromPositions.unvaluedPositions,
      requiredContribution: progress.requiredContribution,
    },
    assumptions: assumptions && {
      annualReturnPct: assumptions.annualReturnPct,
      annualInflationPct: assumptions.annualInflationPct,
      annualReturnSource: assumptions.annualReturnSource,
      annualReturnReason: assumptions.reason,
    },
    fromSimulation: (row.targetConversion as GoalTargetConversion | null) ?? null,
    disclaimer: SIMULATION_DISCLAIMER,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
