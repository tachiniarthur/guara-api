import { Injectable } from "@nestjs/common";
import { AppException, ErrorCode } from "@/common/errors";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { MarketService } from "@/modules/market/market.service";
import {
  type MarketHistoryRange,
  PERFORMANCE_PERIODS,
  type Position,
  type PositionDetailsResponse,
  type PositionHistoryQuery,
  type PositionHistoryResponse,
  type PositionMarketResponse,
  type PositionScreenResponse,
} from "@/shared/schemas";
import { listedSymbol } from "./position-item";
import { type MarketSource, toPositionDetails } from "./position-details.mapper";
import { toPositionHistory, toPositionMarket } from "./position-market.mapper";
import { toPositionScreen } from "./position-screen.mapper";

const COMPARABLE_RANGES: ReadonlySet<MarketHistoryRange> = new Set(PERFORMANCE_PERIODS);

/** Página de uma posição: o cadastro da pessoa e, quando há ticker, os dados de mercado. */
@Injectable()
export class PositionScreenService {
  constructor(
    private readonly investments: InvestmentsService,
    private readonly market: MarketService,
    private readonly plans: PlanLimitsService,
  ) {}

  async getPosition(userId: string, id: string, now = new Date()): Promise<PositionScreenResponse> {
    return toPositionScreen(await this.investments.get(userId, id, now));
  }

  async getMarket(userId: string, id: string, now = new Date()): Promise<PositionMarketResponse> {
    const symbol = await this.getListedSymbol(userId, id, now);
    return toPositionMarket(await this.market.getAsset(userId, symbol, now));
  }

  async getHistory(
    userId: string,
    id: string,
    { range }: PositionHistoryQuery,
    now = new Date(),
  ): Promise<PositionHistoryResponse> {
    const symbol = await this.getListedSymbol(userId, id, now);
    const history = await this.market.getHistory(userId, symbol, range, now);
    const performance = COMPARABLE_RANGES.has(range)
      ? await this.market.getPerformance(userId, symbol, now)
      : [];
    return toPositionHistory(history, performance);
  }

  async getDetails(userId: string, id: string, now = new Date()): Promise<PositionDetailsResponse> {
    const position = await this.investments.get(userId, id, now);
    return toPositionDetails(position, await this.findMarketSource(userId, position, now));
  }

  private async getListedSymbol(userId: string, id: string, now: Date): Promise<string> {
    const symbol = listedSymbol(await this.investments.get(userId, id, now));
    if (!symbol) throw AppException.notFound("Essa posição não tem cotação de mercado.");
    return symbol;
  }

  /** As fichas aparecem mesmo sem mercado: a falha dele vira um aviso na tela. */
  private async findMarketSource(
    userId: string,
    position: Position,
    now: Date,
  ): Promise<MarketSource> {
    const symbol = listedSymbol(position);
    if (!symbol) return { status: "not_applicable", market: null };
    const { allowed } = await this.plans.check(userId, PlanFeature.ASSET_PAGE);
    if (!allowed) return { status: "plan_limit", market: null };
    try {
      return { status: "included", market: await this.market.getAsset(userId, symbol, now) };
    } catch (error) {
      // O ativo pode ter saído do catálogo depois do cadastro.
      const isMissing = error instanceof AppException && error.code === ErrorCode.NOT_FOUND;
      if (isMissing) return { status: "unavailable", market: null };
      throw error;
    }
  }
}
