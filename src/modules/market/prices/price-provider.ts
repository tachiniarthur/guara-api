import type { AssetType } from "@/shared/schemas";

/**
 * Contrato comum dos provedores de preço. Cada provedor cobre um mercado; o `PriceRouter`
 * escolhe pelo MIC. Para trocar de provedor (ex.: Marketstack nos EUA), basta implementar esta
 * interface e mudar o mapa do roteador.
 */

export type PriceSource = "brapi" | "twelve_data";

/** Mercados cobertos hoje: Brasil (B3, sem MIC ou BVMF) e EUA. */
export type PriceMarket = "br" | "us";

export interface PriceTarget {
  symbol: string;
  /** Bolsa (ISO 10383). `null` = B3. */
  micCode: string | null;
  /** Tipo do ativo no catálogo, quando se sabe (a Brapi cota cripto por outra rota). */
  assetType?: AssetType;
}

export interface PriceQuote {
  symbol: string;
  micCode: string | null;
  /** Último preço na moeda do ativo, texto decimal. `null` = sem preço. */
  price: string | null;
  previousClose: string | null;
  /** Variação do dia em %, 2 casas. */
  changePercent: string | null;
  /** Moeda do ativo (ISO 4217). */
  currency: string;
  /** Momento da última negociação, segundo a fonte. */
  asOf: Date | null;
  /** Quando buscamos na fonte (o dado pode estar em cache). */
  fetchedAt: Date | null;
  source: PriceSource;
  /** O preço tem atraso (ex.: Brapi atualiza a cada 15 ou 30 min conforme o plano). */
  delayed: boolean;
}

export interface PriceFetchOptions {
  /** Só o worker repete depois de 429 (esperar o próximo minuto não cabe numa requisição). */
  retryOnRateLimit?: boolean;
}

export interface PriceProvider {
  readonly source: PriceSource;
  /** Cotação por alvo, com a chave de `priceKey`. Sem cotação: `null` (nunca inventa). */
  getQuotes(
    targets: PriceTarget[],
    now: Date,
    options?: PriceFetchOptions,
  ): Promise<Map<string, PriceQuote | null>>;
}

/** Chave de um ativo entre mercados: o ticker sozinho colide (ex.: `BTC` cripto × NYSE Arca). */
export const priceKey = (symbol: string, micCode: string | null | undefined): string =>
  micCode ? `${symbol}@${micCode}` : symbol;
