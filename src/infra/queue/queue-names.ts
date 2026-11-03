/**
 * Nomes de todas as filas e jobs. Nunca escreva o nome de uma fila como string solta em outro
 * lugar: importe daqui, para producer e processor não divergirem.
 */
export const QueueName = {
  SYSTEM: "system",
  MARKET: "market",
  NOTIFICATIONS: "notifications",
  PORTFOLIO: "portfolio",
  SPENDING: "spending",
  REPORTS: "reports",
  CONNECTIONS: "connections",
  BELONGINGS: "belongings",
  ACCOUNTS: "accounts",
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

export const SpendingJob = {
  /**
   * Lançamentos novos ou alterados de um usuário, enfileirado pelo sync depois de gravar (e pelo
   * seed de desenvolvimento). Os detectores de gastos (assinaturas, tetos, fora do padrão) são
   * processors desta fila.
   */
  TRANSACTIONS_SYNCED: "transactions-synced",
  /** Reaplica uma regra de categorização nos lançamentos dos últimos 90 dias (E05). */
  APPLY_CATEGORY_RULE: "apply-category-rule",
} as const;

export interface ApplyCategoryRuleJobData {
  userId: string;
  ruleId: string;
}

export interface TransactionsSyncedJobData {
  userId: string;
  transactionIds: string[];
  /** Primeira sincronização da conexão (histórico): detectores de aviso ignoram. */
  firstSync: boolean;
}

export const ReportsJob = {
  /** Gera o arquivo de um pedido de relatório e grava no Storage. jobId = id do pedido. */
  GENERATE: "generate-report",
  /** Apaga do Storage os arquivos vencidos (7 dias) e marca os pedidos como `expired`. */
  PURGE_EXPIRED: "purge-expired-reports",
} as const;

export interface GenerateReportJobData {
  userId: string;
  exportId: string;
}

export const ConnectionsJob = {
  /** Marca as conexões com consentimento vencendo ou vencido e avisa o usuário (E11). */
  CHECK_CONSENTS: "check-consent-expiry",
} as const;

export const BelongingsJob = {
  /** Atualiza o valor dos veículos da FIPE com a tabela do mês. */
  REFRESH_FIPE_VALUES: "refresh-fipe-values",
} as const;

export const AccountsJob = {
  /** Apaga os cadastros que nunca confirmaram o e-mail (código de 6 dígitos) há mais de 7 dias. */
  CLEANUP_UNCONFIRMED: "cleanup-unconfirmed-users",
} as const;
