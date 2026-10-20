/**
 * Nomes de todas as filas e jobs. Nunca escreva o nome de uma fila como string solta em outro
 * lugar: importe daqui, para producer e processor não divergirem.
 */
export const QueueName = {
  SYSTEM: "system",
} as const;
export type QueueName = (typeof QueueName)[keyof typeof QueueName];

export const SystemJob = {
  PING: "ping",
} as const;

export interface PingJobData {
  requestedAt: string;
}
