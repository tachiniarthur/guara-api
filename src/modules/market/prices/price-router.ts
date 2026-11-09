import { Injectable } from "@nestjs/common";
import { isUsMicCode } from "@/integrations";
import { UsPriceProvider } from "./access";
import { BrapiPriceProvider } from "./brapi.provider";
import type {
  PriceFetchOptions,
  PriceMarket,
  PriceProvider,
  PriceQuote,
  PriceTarget,
} from "./price-provider";
import { priceKey } from "./price-provider";
import { type PriceViewer, UsQuotesLicense } from "./us-quotes-license";

/** MIC da B3 (ISO 10383). Sem MIC também é B3. */
export const B3_MIC_CODE = "BVMF";

/** Mercado de um MIC; `null` para bolsa que ainda não cotamos (ex.: Europa, UCITS). */
export function marketOf(micCode: string | null | undefined): PriceMarket | null {
  if (!micCode || micCode === B3_MIC_CODE) return "br";
  return isUsMicCode(micCode) ? "us" : null;
}

/**
 * Escolhe o provedor pelo mercado: B3 (ações, FIIs, ETFs, BDRs, cripto) → Brapi; EUA → Twelve
 * Data (no worker, direto; na API, pelo cache e pela fila: `UsPriceProvider`). Trocar de provedor num mercado é mudar uma linha de `providers`. A trava de licença dos
 * EUA vale antes de chamar o provedor.
 */
@Injectable()
export class PriceRouter {
  private readonly providers: Record<PriceMarket, PriceProvider>;

  constructor(
    brapi: BrapiPriceProvider,
    us: UsPriceProvider,
    private readonly license: UsQuotesLicense,
  ) {
    this.providers = { br: brapi, us };
  }

  async getQuotes(
    viewer: PriceViewer,
    targets: PriceTarget[],
    now: Date,
    options: PriceFetchOptions = {},
  ): Promise<Map<string, PriceQuote | null>> {
    const result = new Map<string, PriceQuote | null>();
    const byMarket = new Map<PriceMarket, PriceTarget[]>();
    for (const target of targets) {
      const market = marketOf(target.micCode);
      const allowed = market !== null && (market !== "us" || this.license.allows(viewer));
      if (!allowed) {
        result.set(priceKey(target.symbol, target.micCode), null);
        continue;
      }
      const normalized = { ...target, micCode: market === "br" ? null : target.micCode };
      byMarket.set(market, [...(byMarket.get(market) ?? []), normalized]);
    }
    await Promise.all(
      [...byMarket].map(async ([market, list]) => {
        const quotes = await this.providers[market].getQuotes(list, now, options);
        for (const [key, quote] of quotes) result.set(key, quote);
      }),
    );
    // Chave como foi pedida (BVMF vira a do ticker sozinho, como a carteira guarda).
    for (const target of targets) {
      const key = priceKey(target.symbol, target.micCode);
      if (!result.has(key)) result.set(key, result.get(target.symbol) ?? null);
    }
    return result;
  }
}
