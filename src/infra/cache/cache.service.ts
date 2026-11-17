import { randomUUID } from "node:crypto";
import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import type Redis from "ioredis";
import { REDIS } from "./redis.provider";

const PREFIX = "guara:";

/** Apaga a chave só se ela ainda guarda o token de quem pegou o lock. */
const RELEASE_LOCK = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

/** Soma 1 na chave; a primeira soma da janela marca quando ela vence. */
const COUNT_IN_WINDOW = `local n = redis.call("incr", KEYS[1]) if n == 1 then redis.call("pexpire", KEYS[1], ARGV[1]) end return n`;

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

  /**
   * Lock com dono: grava um token novo se a chave não existir e devolve o token (ou `null` se
   * outro já tem o lock). O TTL solta o lock se o processo cair antes do `releaseLock`.
   */
  async acquireLock(key: string, ttlSeconds: number): Promise<string | null> {
    const token = randomUUID();
    const result = await this.redis.set(PREFIX + key, token, "EX", ttlSeconds, "NX");
    return result === "OK" ? token : null;
  }

  /** Solta o lock só se ainda for de quem pegou (expirado e pego por outro, fica). */
  async releaseLock(key: string, token: string): Promise<void> {
    await this.redis.eval(RELEASE_LOCK, 1, PREFIX + key, token);
  }

  /**
   * Conta mais um pedido na janela da chave e devolve quantos já houve nela. A janela começa no
   * primeiro pedido e dura `windowMs` (limite de pedidos compartilhado entre as instâncias).
   */
  async countInWindow(key: string, windowMs: number): Promise<number> {
    return Number(await this.redis.eval(COUNT_IN_WINDOW, 1, PREFIX + key, windowMs));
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
