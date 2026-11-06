import type postgres from "postgres";

export interface CatalogAsset {
  symbol: string;
  name: string;
  assetType: string;
}

/**
 * Grava os ativos do teste no catálogo (por cima do que houver, como o seed local) e devolve a
 * função que desfaz: apaga os do teste e põe de volta as linhas que existiam antes. O catálogo é
 * global; sem isso, o resultado do teste dependeria do que o banco local já tem.
 */
export async function useCatalog(sql: postgres.Sql, assets: CatalogAsset[]) {
  const symbols = assets.map((asset) => asset.symbol);
  const saved = await snapshotCatalog(sql, symbols);
  for (const asset of assets) {
    await sql`
      insert into public.asset_catalog (symbol, name, asset_type, last_synced_at)
      values (${asset.symbol}, ${asset.name}, ${asset.assetType}, now())
      on conflict (symbol) do update set
        name = excluded.name, long_name = null, asset_type = excluded.asset_type,
        is_active = true, last_synced_at = excluded.last_synced_at
    `;
  }
  return saved;
}

/** Guarda as linhas atuais desses símbolos; `restore()` volta o catálogo a elas. */
export async function snapshotCatalog(sql: postgres.Sql, symbols: string[]) {
  const rows = await sql<Record<string, unknown>[]>`
    select * from public.asset_catalog where symbol in ${sql(symbols)}
  `;
  return {
    async restore() {
      await sql`delete from public.asset_catalog where symbol in ${sql(symbols)}`;
      for (const row of rows) await sql`insert into public.asset_catalog ${sql(row)}`;
    },
  };
}
