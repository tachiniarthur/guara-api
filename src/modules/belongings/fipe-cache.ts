import { Injectable } from "@nestjs/common";
import { CacheService } from "@/infra/cache";
import { isUpstreamError } from "@/integrations";

const FRESH = "fipe:";
const STALE = "fipe:stale:";
/** Cópia de segurança: servida quando a FIPE falha e o dado novo já expirou. */
const STALE_TTL_SECONDS = 60 * 24 * 60 * 60;

/**
 * Cache da tabela FIPE (global, sem usuário), no mesmo padrão do cache do mercado: o valor vai
 * embrulhado em `{ value }` para distinguir "não tem no cache" de "a FIPE disse que não existe"
 * (`null`), e uma cópia de segurança cobre a FIPE fora do ar.
 */
@Injectable()
export class FipeCache {
  constructor(private readonly cache: CacheService) {}

  /**
   * Lê do cache ou busca na FIPE e grava. Se a FIPE falhar (`UpstreamError`), serve a cópia de
   * segurança com `stale: true`; sem ela, o erro sobe.
   */
  async remember<T>(
    key: string,
    ttlSeconds: number,
    fetch: () => Promise<T>,
  ): Promise<{ value: T; stale: boolean }> {
    const hit = await this.cache.get<{ value: T }>(FRESH + key);
    if (hit) return { value: hit.value, stale: false };
    try {
      const value = await fetch();
      await this.cache.set(FRESH + key, { value }, ttlSeconds);
      if (value !== null) await this.cache.set(STALE + key, { value }, STALE_TTL_SECONDS);
      return { value, stale: false };
    } catch (error) {
      if (!isUpstreamError(error)) throw error;
      const old = await this.cache.get<{ value: T }>(STALE + key);
      if (old) return { value: old.value, stale: true };
      throw error;
    }
  }
}
