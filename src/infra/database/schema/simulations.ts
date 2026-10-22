import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { investmentPositions } from "./investments";
import {
  createdAtOnly,
  ownedParentPolicies,
  ownerPolicies,
  timestamps,
  userIdColumn,
} from "./_shared";

/**
 * Simulações salvas. Guardam a entrada e as premissas já resolvidas (taxas e de onde vieram);
 * o resultado é recalculado na leitura pelas funções de `shared/simulations`, então a mesma
 * simulação sempre dá o mesmo número.
 */
export const simulations = pgTable(
  "simulations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    input: jsonb("input").notNull(),
    assumptions: jsonb("assumptions").notNull(),
    ...timestamps,
  },
  (t) => [
    index("simulations_user_id_created_at_idx").on(t.userId, t.createdAt.desc()),
    check("simulations_kind_check", sql`${t.kind} in ('retirement', 'goal', 'spending_cut')`),
    ...ownerPolicies("simulations", t.userId),
  ],
).enableRLS();

export type SimulationRow = typeof simulations.$inferSelect;

/**
 * Metas: um valor (nominal, o que a pessoa quer ter na data) até uma data, com vínculo opcional
 * com a simulação que a originou. O progresso vem do valor informado (`manual`) ou da soma do
 * valor atual das posições vinculadas em `goal_positions` (`positions`).
 */
export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    name: text("name").notNull(),
    targetCents: bigint("target_cents", { mode: "number" }).notNull(),
    targetDate: date("target_date", { mode: "string" }).notNull(),
    simulationId: uuid("simulation_id").references(() => simulations.id, {
      onDelete: "set null",
    }),
    progressSource: text("progress_source").notNull().default("manual"),
    currentAmountCents: bigint("current_amount_cents", { mode: "number" }),
    currentAmountDate: date("current_amount_date", { mode: "string" }),
    /** Como o alvo saiu da simulação (reais de hoje → nominal na data); null se informado. */
    targetConversion: jsonb("target_conversion"),
    ...timestamps,
  },
  (t) => [
    index("goals_user_id_target_date_idx").on(t.userId, t.targetDate),
    index("goals_simulation_id_idx").on(t.simulationId),
    check("goals_target_check", sql`${t.targetCents} > 0`),
    check("goals_progress_source_check", sql`${t.progressSource} in ('manual', 'positions')`),
    check("goals_current_amount_check", sql`${t.currentAmountCents} >= 0`),
    check(
      "goals_current_amount_date_check",
      sql`(${t.currentAmountCents} is null) = (${t.currentAmountDate} is null)`,
    ),
    ...ownerPolicies("goals", t.userId),
    ...ownedParentPolicies("goals", t.simulationId, {
      table: "simulations",
      id: "id",
      userId: "user_id",
      nullable: true,
    }),
  ],
).enableRLS();

export type GoalRow = typeof goals.$inferSelect;

/**
 * Posições cujo valor atual conta para a meta (progresso `positions`). Uma posição conta para
 * uma meta só, para o mesmo dinheiro não aparecer em duas. Só inserção e remoção.
 */
export const goalPositions = pgTable(
  "goal_positions",
  {
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    positionId: uuid("position_id")
      .notNull()
      .references(() => investmentPositions.id, { onDelete: "cascade" }),
    userId: userIdColumn(),
    ...createdAtOnly,
  },
  (t) => [
    primaryKey({ columns: [t.goalId, t.positionId] }),
    unique("goal_positions_position_id_key").on(t.positionId),
    index("goal_positions_user_id_idx").on(t.userId),
    ...ownerPolicies("goal_positions", t.userId),
    ...ownedParentPolicies("goal_positions", t.goalId, {
      table: "goals",
      id: "id",
      userId: "user_id",
      name: "goal",
    }),
    ...ownedParentPolicies("goal_positions", t.positionId, {
      table: "investment_positions",
      id: "id",
      userId: "user_id",
      name: "position",
    }),
  ],
).enableRLS();
