import { schema } from "@/infra/database";
import type { Seeder } from "./seeder";

/**
 * Taxas de referência (CDI, Selic, IPCA 12m), tabela global. Só grava as que ainda não existem:
 * a sincronização de verdade (Brapi paga) substitui depois.
 */
export const ReferenceRatesSeeder: Seeder = {
  name: "ReferenceRatesSeeder",
  async run({ db, data: { portfolio }, now, log }) {
    const rows = await db
      .insert(schema.referenceRates)
      .values(portfolio.referenceRates.map((rate) => ({ ...rate, syncedAt: now })))
      .onConflictDoNothing()
      .returning({ series: schema.referenceRates.series });
    log(
      rows.length ? `taxas gravadas: ${rows.map((r) => r.series).join(", ")}` : "taxas já existiam",
    );
  },
};
