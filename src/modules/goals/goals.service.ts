import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { Database, type DbExecutor } from "@/infra/database";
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
  type GoalTargetConversion,
  SIMULATION_DISCLAIMER,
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

const issue = (path: string, message: string) => ({ path, code: "custom", message });

/** Violação de `goal_positions_position_id_key` (corrida entre duas metas pela mesma posição). */
function isPositionTaken(error: unknown): boolean {
  for (let current = error; current; current = (current as { cause?: unknown }).cause) {
    const pg = current as { code?: string; constraint_name?: string };
    if (pg.code === "23505" && pg.constraint_name === "goal_positions_position_id_key") return true;
  }
  return false;
}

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
    let { name, targetCents, targetDate } = body;
    let targetConversion: GoalTargetConversion | null = null;
    if (body.simulationId) {
      const fromSimulation = await this.simulations.goalSuggestion(userId, body.simulationId);
      if (!fromSimulation) {
        throw AppException.validation("Simulação não encontrada.", [
          issue("simulationId", "simulação não encontrada"),
        ]);
      }
      name ??= fromSimulation.name;
      targetDate ??= addMonthsToDayKey(today, fromSimulation.suggestion.months);
      if (targetCents === undefined) {
        // O alvo da simulação é em reais de hoje; a meta guarda o nominal na data dela.
        targetConversion = goalTargetFromSimulation({
          targetTodayCents: fromSimulation.suggestion.targetTodayCents,
          annualInflationPct: fromSimulation.annualInflationPct,
          months: wholeMonthsBetween(today, targetDate),
        });
        targetCents = targetConversion.targetNominalCents;
      }
    }
    if (!name || !targetCents || !targetDate) {
      throw AppException.validation(
        "A simulação não tem um alvo para virar meta. Informe o valor em targetCents.",
        [issue("targetCents", "informe o valor da meta")],
      );
    }
    assertNotPast(targetDate, today);

    const positionIds = body.positionIds ?? [];
    assertSourceFields(body.progressSource, body.currentAmountCents, positionIds);
    await this.assertOwnPositions(userId, positionIds, now);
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
    if (body.targetDate !== undefined) assertNotPast(body.targetDate, today);
    assertSourceFields(source, body.currentAmountCents ?? undefined, body.positionIds ?? []);
    if (body.positionIds) await this.assertOwnPositions(userId, body.positionIds, now);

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

  private async assertOwnPositions(userId: string, positionIds: string[], now: Date) {
    if (positionIds.length === 0) return;
    const valuation = await this.investments.investedValue(userId, now);
    const own = new Set(valuation.positions.map((position) => position.id));
    const unknown = positionIds.filter((positionId) => !own.has(positionId));
    if (unknown.length > 0) {
      throw AppException.validation(
        "Alguma posição não foi encontrada na sua carteira.",
        unknown.map((positionId) =>
          issue(`positionIds.${positionIds.indexOf(positionId)}`, "posição não encontrada"),
        ),
      );
    }
  }

  private async assertPositionsFree(
    tx: DbExecutor,
    userId: string,
    goalId: string | null,
    positionIds: string[],
  ) {
    const taken = await this.repository.positionsInOtherGoals(tx, userId, goalId, positionIds);
    if (taken.length > 0) throw positionTaken(taken);
  }

  /** A checagem prévia dá a mensagem; a unique do banco cobre a corrida entre duas metas. */
  private async mapPositionConflict<T>(positionIds: string[], work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isPositionTaken(error)) throw positionTaken(positionIds);
      throw error;
    }
  }
}

function assertNotPast(targetDate: string, today: string) {
  if (targetDate < today) {
    throw AppException.validation("A data da meta já passou. Escolha hoje ou uma data futura.", [
      issue("targetDate", "data no passado"),
    ]);
  }
}

function assertSourceFields(
  source: Goal["progressSource"],
  currentAmountCents: number | undefined,
  positionIds: string[],
) {
  if (source === "manual" && positionIds.length > 0) {
    throw AppException.validation(
      "Posições só contam com progressSource=positions. Mude a origem do progresso.",
      [issue("positionIds", "só com progressSource=positions")],
    );
  }
  if (source === "positions" && currentAmountCents !== undefined) {
    throw AppException.validation(
      "Com progressSource=positions o valor vem das posições; não informe currentAmountCents.",
      [issue("currentAmountCents", "só com progressSource=manual")],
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

function toGoal(row: GoalWithPositions, context: ProgressContext): Goal {
  const fromPositions =
    row.progressSource === "positions"
      ? currentFromPositions(row, context.valuation)
      : { currentCents: row.currentAmountCents, unvaluedPositions: 0 };
  const assumptions = context.assumptionsFor(wholeMonthsBetween(context.today, row.targetDate));
  const progress = goalProgress({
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
