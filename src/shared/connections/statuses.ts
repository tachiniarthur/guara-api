/**
 * Estados de uma conexão de Open Finance: `syncing` (criando ou atualizando), `pending_user`
 * (esperando a pessoa autorizar no banco), `active`, `expiring`, `expired`, `revoked` e `error`.
 */
export const CONNECTION_STATUSES = [
  "syncing",
  "pending_user",
  "active",
  "expiring",
  "expired",
  "revoked",
  "error",
] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];
