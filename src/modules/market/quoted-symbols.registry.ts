import { Injectable, Logger } from "@nestjs/common";
import type { QuoteSnapshot } from "./quotes.service";

/** Devolve os tickers que um módulo acompanha (ex.: posições da carteira, alertas ativos). */
export type QuotedSymbolsSource = () => Promise<string[]>;
/** Chamado depois de cada atualização com as cotações novas (ex.: checar alertas de preço). */
export type QuotesRefreshedListener = (quotes: Map<string, QuoteSnapshot | null>) => Promise<void>;

/**
 * Ponto de extensão do job `refresh-quotes`, no worker. Outros módulos registram aqui, no
 * `onModuleInit`, de onde vêm os tickers e o que fazer com as cotações novas; o mercado não
 * precisa conhecer carteira nem alertas.
 */
@Injectable()
export class QuotedSymbolsRegistry {
  private readonly logger = new Logger(QuotedSymbolsRegistry.name);
  private readonly sources = new Map<string, QuotedSymbolsSource>();
  private readonly listeners = new Map<string, QuotesRefreshedListener>();

  registerSource(name: string, source: QuotedSymbolsSource): void {
    this.sources.set(name, source);
  }

  onQuotesRefreshed(name: string, listener: QuotesRefreshedListener): void {
    this.listeners.set(name, listener);
  }

  /** União dos tickers de todas as fontes, sem repetição. */
  async collect(): Promise<string[]> {
    const lists = await Promise.all([...this.sources.values()].map((source) => source()));
    return [...new Set(lists.flat().map((symbol) => symbol.toUpperCase()))];
  }

  /** Avisa todos os ouvintes; a falha de um não impede os outros (fica no log). */
  async notify(quotes: Map<string, QuoteSnapshot | null>): Promise<void> {
    await Promise.all(
      [...this.listeners].map(async ([name, listener]) => {
        try {
          await listener(quotes);
        } catch (error) {
          this.logger.error({ listener: name, err: error }, "ouvinte de cotações falhou");
        }
      }),
    );
  }
}
