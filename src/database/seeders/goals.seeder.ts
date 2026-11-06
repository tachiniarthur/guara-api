import { and, eq, inArray } from "drizzle-orm";
import { schema } from "@/infra/database";
import type { Seeder } from "./seeder";

const { goalPositions, goals, investmentPositions, simulations } = schema;

/**
 * Metas: reserva de emergência (progresso pelas posições de renda fixa), viagem (ligada à
 * simulação de mesmo nome) e entrada do apartamento. Rode depois de `InvestmentsSeeder` e
 * `SimulationsSeeder`; sem eles, a meta fica sem o vínculo.
 */
export const GoalsSeeder: Seeder = {
  name: "GoalsSeeder",
  async run({ db, userId, today, data: { portfolio }, log }) {
    const keyToName = new Map(portfolio.positions.map((p) => [p.key, p.name]));
    for (const goal of portfolio.goals) {
      const [simulation] = goal.simulation
        ? await db
            .select({ id: simulations.id })
            .from(simulations)
            .where(and(eq(simulations.userId, userId), eq(simulations.name, goal.simulation)))
            .limit(1)
        : [];
      const linked =
        goal.progress.source === "positions"
          ? await db
              .select({ id: investmentPositions.id })
              .from(investmentPositions)
              .where(
                and(
                  eq(investmentPositions.userId, userId),
                  inArray(
                    investmentPositions.name,
                    goal.progress.positions.map((key) => keyToName.get(key)!),
                  ),
                ),
              )
          : [];
      const byPositions = goal.progress.source === "positions" && linked.length > 0;
      const manual = goal.progress.source === "manual" ? goal.progress.currentCents : 0;
      const [row] = await db
        .insert(goals)
        .values({
          userId,
          name: goal.name,
          targetCents: goal.targetCents,
          targetDate: goal.targetDate,
          simulationId: simulation?.id ?? null,
          progressSource: byPositions ? "positions" : "manual",
          currentAmountCents: byPositions ? null : manual,
          currentAmountDate: byPositions ? null : today,
        })
        .returning({ id: goals.id });
      if (byPositions) {
        await db
          .insert(goalPositions)
          .values(linked.map((p) => ({ userId, goalId: row!.id, positionId: p.id })))
          .onConflictDoNothing();
      }
    }
    log(`${portfolio.goals.length} metas`);
  },
};
