import { Injectable, Logger } from "@nestjs/common";
import type { PriceQuote } from "./price-provider";
import { priceKey } from "./price-provider";

export interface ForeignListing {
  symbol: string;
  micCode: string;
}

/** Pares (ticker, bolsa) de fora que um módulo acompanha (ex.: alertas de preço ativos). */
export type ForeignListingsSource = () => Promise<ForeignListing[]>;
/** Chamado com as cotações de fora recém-buscadas (ex.: conferir alertas). */
export type ForeignQuotesListener = (quotes: Map<string, PriceQuote | null>) => Promise<void>;

/**
 * Ponto de extensão das cotações de fora no worker, como o `QuotedSymbolsRegistry` da B3:
 * módulos registram de onde vêm os pares (além das posições) e o que fazer com as cotações
 * novas, sem o mercado conhecer alertas.
 */
@Injectable()
export class ForeignListingsRegistry {
  private readonly logger = new Logger(ForeignListingsRegistry.name);
  private readonly sources = new Map<string, ForeignListingsSource>();
  private readonly listeners = new Map<string, ForeignQuotesListener>();

  registerSource(name: string, source: ForeignListingsSource): void {
    this.sources.set(name, source);
  }

  onQuotesRefreshed(name: string, listener: ForeignQuotesListener): void {
    this.listeners.set(name, listener);
  }

  /** União dos pares de todas as fontes, sem repetição. */
  async collect(): Promise<ForeignListing[]> {
    const lists = await Promise.all([...this.sources.values()].map((source) => source()));
    return dedupeListings(lists.flat());
  }

  /** Avisa todos os ouvintes; a falha de um não impede os outros (fica no log). */
  async notify(quotes: Map<string, PriceQuote | null>): Promise<void> {
    if (quotes.size === 0) return;
    await Promise.all(
      [...this.listeners].map(async ([name, listener]) => {
        try {
          await listener(quotes);
        } catch (error) {
          this.logger.error({ listener: name, err: error }, "ouvinte de cotações de fora falhou");
        }
      }),
    );
  }
}

export function dedupeListings(listings: ForeignListing[]): ForeignListing[] {
  const unique = new Map<string, ForeignListing>();
  for (const listing of listings) {
    const normalized = {
      symbol: listing.symbol.toUpperCase(),
      micCode: listing.micCode.toUpperCase(),
    };
    unique.set(priceKey(normalized.symbol, normalized.micCode), normalized);
  }
  return [...unique.values()];
}
