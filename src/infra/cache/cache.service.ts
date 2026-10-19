import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import type Redis from "ioredis";
import { REDIS } from "./redis.provider";

const PREFIX = "guara:";

/**
 * Cache em Redis com valores JSON. As chaves recebem o prefixo `guara:` e devem incluir o
 * `userId` sempre que o valor for de um usuário.
 */
@Injectable()
export class CacheService implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.redis.get(PREFIX + key);
    return raw === null ? null : (JSON.parse(raw) as T);
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    await this.redis.set(PREFIX + key, JSON.stringify(value), "EX", ttlSeconds);
  }

  /** Grava só se a chave não existir. Devolve `true` se gravou (útil como lock). */
  async setIfAbsent(key: string, value: unknown, ttlSeconds: number): Promise<boolean> {
    const result = await this.redis.set(
      PREFIX + key,
      JSON.stringify(value),
      "EX",
      ttlSeconds,
      "NX",
    );
    return result === "OK";
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(PREFIX + key);
  }

  async ping(): Promise<void> {
    await this.redis.ping();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit().catch(() => this.redis.disconnect());
  }
}
