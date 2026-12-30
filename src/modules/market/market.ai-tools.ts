import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { ToolRegistry, defineTool } from "@/modules/ai";
import { brl, pct } from "@/shared/ai";
import { MarketService } from "./market.service";

/** Tools de mercado para o Lobo Guará: cotação de tickers da B3. */
@Injectable()
export class MarketAiTools implements OnModuleInit {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly market: MarketService,
  ) {}

  onModuleInit(): void {
    this.registry.register(
      defineTool({
        name: "get_quotes",
        label: "as cotações",
        description:
          "Cotação atual de até 10 tickers da B3 (ex.: PETR4, BOVA11): preço, variação do dia e " +
          "horário. Ticker fora do catálogo ou sem cotação volta com preço null.",
        inputSchema: z.object({
          symbols: z
            .array(
              z
                .string()
                .trim()
                .toUpperCase()
                .regex(/^[A-Z0-9]{4,12}$/),
            )
            .min(1)
            .max(10),
        }),
        execute: async ({ userId }, { symbols }) => {
          const quotes = await this.market.getQuotes(userId, symbols);
          return {
            marketOpen: quotes.marketOpen,
            quotes: quotes.data.map((quote) => ({
              symbol: quote.symbol,
              price: brl(quote.priceCents),
              dayChangePct: pct(quote.changePercent),
              quotedAt: quote.quotedAt,
            })),
          };
        },
      }),
    );
  }
}
