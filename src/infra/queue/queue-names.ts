/**
 * Nomes de todas as filas e jobs. Nunca escreva o nome de uma fila como string solta em outro
 * lugar: importe daqui, para producer e processor não divergirem.
 */
export const QueueName = {
  SYSTEM: "system",
  MARKET: "market",
} as const;
export type QueueName = (typeof QueueName)[keyof typeof QueueName];

export const SystemJob = {
  PING: "ping",
} as const;

export interface PingJobData {
  requestedAt: string;
}

export const MarketJob = {
  /** Atualiza o cache das cotações dos tickers que algum módulo acompanha (carteira, alertas). */
  REFRESH_QUOTES: "refresh-quotes",
  /** Sincroniza `asset_catalog` com a lista de tickers da Brapi. */
  SYNC_ASSET_CATALOG: "sync-asset-catalog",
} as const;
