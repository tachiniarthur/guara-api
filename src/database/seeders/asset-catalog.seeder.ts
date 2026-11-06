import { schema } from "@/infra/database";
import type { Seeder } from "./seeder";

/** Ativos da carteira de exemplo no catálogo global, se ainda não estiverem lá. */
export const AssetCatalogSeeder: Seeder = {
  name: "AssetCatalogSeeder",
  async run({ db, data: { portfolio }, now, log }) {
    const rows = await db
      .insert(schema.assetCatalog)
      .values(portfolio.catalog.map((entry) => ({ ...entry, lastSyncedAt: now })))
      .onConflictDoNothing()
      .returning({ symbol: schema.assetCatalog.symbol });
    log(`${rows.length} ativos novos no catálogo`);
  },
};
