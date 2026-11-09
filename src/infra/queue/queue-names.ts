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
  /** Atualiza `reference_rates` (CDI, Selic, IPCA) pela Brapi (`/v2/macro`, plano Startup ou Pro). */
  SYNC_REFERENCE_RATES: "sync-reference-rates",
  /**
   * Busca na fonte o que a API não achou no cache (cotação dos EUA, câmbio, ativo dos EUA) e
   * grava. A API espera alguns segundos pelo fim do job e lê o cache de novo: só o worker grava
   * nas tabelas globais e gasta créditos.
   */
  FETCH_PRICES: "fetch-prices",
  /** Atualiza as cotações dos EUA das posições (só pares distintos, dentro do orçamento). */
  REFRESH_FOREIGN_QUOTES: "refresh-foreign-quotes",
} as const;

export interface FetchPricesJobData {
  /** Cotações dos EUA a buscar (ticker e MIC). */
  quotes?: Array<{ symbol: string; micCode: string }>;
  /** Câmbio do momento. */
  fxCurrent?: boolean;
  /** Fechamentos PTAX dos dias ("YYYY-MM-DD"). */
  fxDays?: string[];
  /** Tickers a procurar nas bolsas dos EUA (cadastro de posição). */
  searchSymbols?: string[];
}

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

export const AccountsJob = {
  /** Apaga os cadastros que nunca confirmaram o e-mail (código de 6 dígitos) há mais de 7 dias. */
  CLEANUP_UNCONFIRMED: "cleanup-unconfirmed-users",
} as const;
