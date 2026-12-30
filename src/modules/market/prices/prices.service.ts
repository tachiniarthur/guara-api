import { Injectable } from "@nestjs/common";
import { toBrlCents } from "./convert";
import { FxSource } from "./access";
import type { FxRate } from "./fx-rates";
import type { PriceFetchOptions, PriceQuote, PriceTarget } from "./price-provider";
import { PriceRouter } from "./price-router";
import type { PriceViewer } from "./us-quotes-license";

/** Cotação com o valor em reais e o câmbio usado (nulo para ativo em real). */
export interface QuoteInBrl {
  quote: PriceQuote;
  /** Preço em centavos de real; `null` quando falta câmbio. */
  priceBrlCents: number | null;
  fx: FxRate | null;
}

/**
 * Cotações de qualquer mercado em reais, para a rota de cotação e para a carteira. Ativo em
 * dólar usa o câmbio do momento (`FxSource.current`); sem câmbio, o valor em reais fica
 * `null` e a tela mostra "—".
 */
@Injectable()
export class PricesService {
  constructor(
    private readonly router: PriceRouter,
    private readonly fx: FxSource,
  ) {}

  /** Só as cotações, na moeda de cada ativo: não busca câmbio. */
  quotes(
    viewer: PriceViewer,
    targets: PriceTarget[],
    now = new Date(),
  ): Promise<Map<string, PriceQuote | null>> {
    return this.router.getQuotes(viewer, targets, now);
  }

  async quotesInBrl(
    viewer: PriceViewer,
    targets: PriceTarget[],
    now = new Date(),
    options: PriceFetchOptions = {},
  ): Promise<Map<string, QuoteInBrl | null>> {
    const quotes = await this.router.getQuotes(viewer, targets, now, options);
    const needsUsd = [...quotes.values()].some((quote) => quote?.currency === "USD");
    const usd = needsUsd ? await this.fx.current("USD-BRL", now) : null;
    const result = new Map<string, QuoteInBrl | null>();
    for (const [key, quote] of quotes) {
      if (!quote) {
        result.set(key, null);
        continue;
      }
      const fx = quote.currency === "BRL" ? null : quote.currency === "USD" ? usd : null;
      result.set(key, { quote, priceBrlCents: toBrlCents(quote.price, quote.currency, fx), fx });
    }
    return result;
  }

  /** Câmbio de um dia (compra, aporte), para converter o que o usuário informou em dólar. */
  fxOn(day: string, now = new Date()): Promise<FxRate | null> {
    return this.fx.on("USD-BRL", day, now);
  }
}
