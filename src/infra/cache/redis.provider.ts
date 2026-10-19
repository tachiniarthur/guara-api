import Redis from "ioredis";

/** Token de injeção do client Redis compartilhado (cache, idempotência, locks). */
export const REDIS = Symbol("REDIS");

export function createRedis(url: string): Redis {
  return new Redis(url, {
    lazyConnect: false,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: true,
    connectionName: "guara-api:cache",
  });
}
