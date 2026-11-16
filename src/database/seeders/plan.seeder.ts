import { schema } from "@/infra/database";
import type { Seeder } from "./seeder";

/** Plano Pro sem vencimento para quem ainda não tem plano (todo plano é pago). */
export const PlanSeeder: Seeder = {
  name: "PlanSeeder",
  async run({ db, userId, persona, log }) {
    if (persona) return log("o plano da persona vem do PersonaSeeder");
    const rows = await db
      .insert(schema.planSubscriptions)
      .values({ userId, planId: "pro", status: "active", source: "dev" })
      .onConflictDoNothing()
      .returning({ planId: schema.planSubscriptions.planId });
    log(rows.length ? "plano Pro ativado" : "o usuário já tinha plano");
  },
};
