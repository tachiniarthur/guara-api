import type { DefaultJobOptions } from "bullmq";

/**
 * Padrão de toda fila: 5 tentativas com backoff exponencial (5s, 10s, 20s, 40s) e limpeza
 * automática dos jobs antigos. Uma fila pode sobrescrever no `registerQueue`.
 */
export const DEFAULT_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 5,
  backoff: { type: "exponential", delay: 5_000 },
  removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
};
