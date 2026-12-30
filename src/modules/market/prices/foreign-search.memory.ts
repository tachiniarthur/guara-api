import { Injectable } from "@nestjs/common";
import { CacheService } from "@/infra/cache";

/** Ativo novo numa bolsa é raro: não vale um crédito a cada tentativa com o ticker errado. */
const REMEMBER_SECONDS = 6 * 60 * 60;

const searchedKey = (symbol: string) => `market:foreign-searched:${symbol}`;

/**
 * Tickers que a fonte dos EUA já respondeu, tendo achado ou não. O worker anota; a API consulta
 * antes de pedir outra busca.
 */
@Injectable()
export class ForeignSearchMemory {
  constructor(private readonly cache: CacheService) {}

  async wasSearched(symbol: string): Promise<boolean> {
    return (await this.cache.get<true>(searchedKey(symbol))) !== null;
  }

  remember(symbol: string): Promise<void> {
    return this.cache.set(searchedKey(symbol), true, REMEMBER_SECONDS);
  }
}
