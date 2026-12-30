import { Logger } from "@nestjs/common";
import Redis from "ioredis";

/** Token de injeção do client Redis compartilhado (cache, idempotência, locks). */
export const REDIS = Symbol("REDIS");

export function createRedis(url: string): Redis {
  const redis = new Redis(url, {
    lazyConnect: false,
    maxRetriesPerRequest: 2,
    // Redis travado não pode segurar os pedidos HTTP (limite de uso, idempotência).
    commandTimeout: 3_000,
    enableOfflineQueue: true,
    connectionName: "guara-api:cache",
  });
  const logger = new Logger("Redis");
  redis.on("error", (error: Error) => logger.warn({ reason: error.message }, "falha na conexão"));
  return redis;
}
