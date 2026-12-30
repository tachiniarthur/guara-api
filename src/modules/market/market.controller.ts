import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { DailyUserLimit } from "@/common/http";
import { PlanFeature, RequiresFeature } from "@/common/plans";
import {
  type AssetDetailResponse,
  type AssetQuoteResponse,
  type AssetSearchResponse,
  type HistoryResponse,
  type QuotesResponse,
  assetDetailResponseSchema,
  assetQuoteQuerySchema,
  assetQuoteResponseSchema,
  assetSearchQuerySchema,
  assetSearchResponseSchema,
  historyQuerySchema,
  historyResponseSchema,
  quotesQuerySchema,
  quotesResponseSchema,
  symbolParamSchema,
} from "@/shared/schemas";
import { MarketService } from "./market.service";

class AssetSearchQueryDto extends createZodDto(assetSearchQuerySchema) {}
class AssetSearchResponseDto extends createZodDto(assetSearchResponseSchema) {}
class QuotesQueryDto extends createZodDto(quotesQuerySchema) {}
class QuotesResponseDto extends createZodDto(quotesResponseSchema) {}
class SymbolParamDto extends createZodDto(symbolParamSchema) {}
class HistoryQueryDto extends createZodDto(historyQuerySchema) {}
class HistoryResponseDto extends createZodDto(historyResponseSchema) {}
class AssetDetailResponseDto extends createZodDto(assetDetailResponseSchema) {}
class AssetQuoteQueryDto extends createZodDto(assetQuoteQuerySchema) {}
class AssetQuoteResponseDto extends createZodDto(assetQuoteResponseSchema) {}

@ApiTags("market")
@Controller("market")
export class MarketController {
  constructor(private readonly market: MarketService) {}

  @Get("assets")
  @ApiOperation({ summary: "Busca ativos da B3 por ticker ou nome" })
  @ZodResponse({ type: AssetSearchResponseDto })
  search(
    @CurrentUser() userId: string,
    @Query() query: AssetSearchQueryDto,
  ): Promise<AssetSearchResponse> {
    return this.market.search(userId, query);
  }

  @Get("quotes")
  @DailyUserLimit("market-quotes", 1_000)
  @ApiOperation({
    summary: "Cotações de até 20 tickers (separados por vírgula)",
    description:
      "Uma entrada por ticker, na ordem pedida. Ticker fora do catálogo ou sem cotação vem com " +
      "os campos null. A atualização segue o plano da fonte de dados (até 30 min no gratuito).",
  })
  @ZodResponse({ type: QuotesResponseDto })
  quotes(@CurrentUser() userId: string, @Query() query: QuotesQueryDto): Promise<QuotesResponse> {
    return this.market.getQuotes(userId, query.symbols);
  }

  @Get("assets/:symbol/quote")
  @DailyUserLimit("market-asset", 2_000)
  @ApiOperation({
    summary: "Cotação de um ativo da B3 ou dos EUA, na moeda dele e em reais",
    description:
      "Sem mic, a B3. Com mic dos EUA (XNAS, XNYS, ARCX, BATS, XASE), ações e ETFs listados lá. " +
      "Dado ausente vem null: sem cotação, sem câmbio (o câmbio depende do plano da fonte) ou " +
      "fora da licença dos dados dos EUA. Nunca 404.",
  })
  @ZodResponse({ type: AssetQuoteResponseDto })
  assetQuote(
    @CurrentUser() userId: string,
    @Param() params: SymbolParamDto,
    @Query() query: AssetQuoteQueryDto,
  ): Promise<AssetQuoteResponse> {
    return this.market.assetQuote(userId, params.symbol, query.mic ?? null);
  }

  @Get("assets/:symbol")
  @DailyUserLimit("market-asset", 2_000)
  @RequiresFeature(PlanFeature.ASSET_PAGE)
  @ApiOperation({
    summary: "Página do ativo: cotação, desempenho, fundamentos e proventos",
    description:
      "Blocos que a fonte não entregou vêm null. O que o plano atual da fonte não cobre aparece " +
      "em dataPlanLimits.",
  })
  @ZodResponse({ type: AssetDetailResponseDto })
  asset(
    @CurrentUser() userId: string,
    @Param() params: SymbolParamDto,
  ): Promise<AssetDetailResponse> {
    return this.market.getAsset(userId, params.symbol);
  }

  @Get("assets/:symbol/history")
  @DailyUserLimit("market-asset", 2_000)
  @RequiresFeature(PlanFeature.ASSET_PAGE)
  @ApiOperation({
    summary: "Histórico diário de fechamento",
    description:
      "Se o plano da fonte não cobre a janela pedida, devolve a maior disponível com " +
      "limitedByPlan=true. 503 UPSTREAM_UNAVAILABLE se a fonte falhar sem cópia em cache.",
  })
  @ZodResponse({ type: HistoryResponseDto })
  history(
    @CurrentUser() userId: string,
    @Param() params: SymbolParamDto,
    @Query() query: HistoryQueryDto,
  ): Promise<HistoryResponse> {
    return this.market.getHistory(userId, params.symbol, query.range);
  }
}
