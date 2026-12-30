import { Injectable } from "@nestjs/common";
import { PricesReader } from "./access";
import type { ForeignListing } from "./foreign-listings.registry";
import { ForeignSearchMemory } from "./foreign-search.memory";
import { PriceFetchRequester } from "./price-fetch.requester";
import { priceKey } from "./price-provider";
import { type ForeignAssetRow, PricesRepository } from "./prices.repository";

/**
 * Ativos listados nos EUA (cadastro de posição), no processo HTTP: lê `foreign_assets` e, se o
 * ticker ainda não estiver lá, pede ao worker para procurar na Twelve Data (1 crédito) e lê de
 * novo. `null` = não achamos (ou a fonte não respondeu a tempo).
 */
@Injectable()
export class ForeignAssetsService {
  constructor(
    private readonly reader: PricesReader,
    private readonly repository: PricesRepository,
    private readonly requester: PriceFetchRequester,
    private readonly searches: ForeignSearchMemory,
  ) {}

  async find(symbol: string, micCode: string): Promise<ForeignAssetRow | null> {
    const read = () =>
      this.reader.read((db) => this.repository.findForeignAsset(db, symbol, micCode));
    const saved = await read();
    if (saved || (await this.searches.wasSearched(symbol))) return saved;
    await this.requester.request({ searchSymbols: [symbol] });
    return read();
  }

  /** Nome dos ativos que já conhecemos, por `priceKey(ticker, bolsa)`. Não busca os que faltam. */
  async namesOf(listings: ForeignListing[]): Promise<Map<string, string>> {
    if (listings.length === 0) return new Map();
    const rows = await this.reader.read((db) => this.repository.findForeignAssets(db, listings));
    return new Map(rows.map((row) => [priceKey(row.symbol, row.micCode), row.name]));
  }
}
