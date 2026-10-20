import { Injectable } from "@nestjs/common";
import { CacheService } from "@/infra/cache";
import { isUpstreamError } from "@/integrations";

const FRESH = "market:";
const STALE = "market:stale:";
/** Cópia de segurança: servida quando a fonte falha e o dado novo já expirou. */
const STALE_TTL_SECONDS = 7 * 24 * 60 * 60;

/**
 * Cache dos dados de mercado (globais, sem usuário). Guarda o valor embrulhado em `{ value }`
 * para distinguir "não tem no cache" de "a fonte disse que não existe" (`null`).
 */
@Injectable()
export class MarketCache {
  constructor(private readonly cache: CacheService) {}

  read<T>(key: string): Promise<{ value: T } | null> {
    return this.cache.get<{ value: T }>(FRESH + key);
  }

  readStale<T>(key: string): Promise<{ value: T } | null> {
    return this.cache.get<{ value: T }>(STALE + key);
  }

  async write<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    await this.cache.set(FRESH + key, { value }, ttlSeconds);
    if (value !== null) await this.cache.set(STALE + key, { value }, STALE_TTL_SECONDS);
  }

  /**
   * Lê do cache ou busca na fonte e grava. Se a fonte falhar (`UpstreamError`), serve a cópia
   * de segurança com `stale: true`; sem ela, o erro sobe.
   */
  async remember<T>(
    key: string,
    ttlSeconds: number,
    fetch: () => Promise<T>,
  ): Promise<{ value: T; stale: boolean }> {
    const hit = await this.read<T>(key);
    if (hit) return { value: hit.value, stale: false };
    try {
      const value = await fetch();
      await this.write(key, value, ttlSeconds);
      return { value, stale: false };
    } catch (error) {
      if (!isUpstreamError(error)) throw error;
      const old = await this.readStale<T>(key);
      if (old) return { value: old.value, stale: true };
      throw error;
    }
  }
}
