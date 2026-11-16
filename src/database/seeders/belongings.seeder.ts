import { schema } from "@/infra/database";
import type { Seeder } from "./seeder";

/** Bens: um apartamento financiado e um carro quitado, pelo valor que a pessoa informa. */
export const BelongingsSeeder: Seeder = {
  name: "BelongingsSeeder",
  async run({ db, userId, data: { portfolio }, log }) {
    if (portfolio.belongings.length === 0) return log("sem bens");
    await db
      .insert(schema.belongings)
      .values(portfolio.belongings.map((item) => ({ userId, ...item })));
    log(`${portfolio.belongings.length} bens`);
  },
};
