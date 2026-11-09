import { Injectable } from "@nestjs/common";
import { PricesReader } from "./access";
import { PriceFetchRequester } from "./price-fetch.requester";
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
  ) {}

  async find(symbol: string, micCode: string): Promise<ForeignAssetRow | null> {
    const read = () =>
      this.reader.read((db) => this.repository.findForeignAsset(db, symbol, micCode));
    const saved = await read();
    if (saved) return saved;
    await this.requester.request({ searchSymbols: [symbol] });
    return read();
  }
}
