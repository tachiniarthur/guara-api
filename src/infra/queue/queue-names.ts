/**
 * Nomes de todas as filas e jobs. Nunca escreva o nome de uma fila como string solta em outro
 * lugar: importe daqui, para producer e processor não divergirem.
 */
export const QueueName = {
  SYSTEM: "system",
  MARKET: "market",
  NOTIFICATIONS: "notifications",
  PORTFOLIO: "portfolio",
  BELONGINGS: "belongings",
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
  /** Atualiza `reference_rates` (CDI, Selic, IPCA) pelo SGS do Banco Central. */
  SYNC_REFERENCE_RATES: "sync-reference-rates",
} as const;

export const NotificationJob = {
  /** Entrega uma notificação da inbox por push e e-mail. jobId = `notification-{id}`. */
  SEND: "send-notification",
  /** Consulta os recibos do Expo ~15 min depois do envio e remove tokens inválidos. */
  CHECK_PUSH_RECEIPTS: "check-push-receipts",
} as const;

export interface SendNotificationJobData {
  notificationId: string;
}

export interface CheckPushReceiptsJobData {
  deliveryId: string;
}

export const PortfolioJob = {
  /** Grava a foto diária do patrimônio de cada usuário com posição (base da evolução). */
  SNAPSHOT: "snapshot-portfolio",
} as const;

export const BelongingsJob = {
  /** Atualiza o valor dos veículos da FIPE com a tabela do mês. */
  REFRESH_FIPE_VALUES: "refresh-fipe-values",
} as const;
