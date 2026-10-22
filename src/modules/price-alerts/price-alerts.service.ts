import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { Database } from "@/infra/database";
import { MarketService } from "@/modules/market/market.service";
import { formatBRL } from "@/shared/money";
import {
  type AlertDirection,
  type AlertStatus,
  alertDistance,
  isAlertConditionMet,
} from "@/shared/price-alerts";
import type {
  CreatePriceAlertRequest,
  PriceAlert,
  PriceAlertListQuery,
  PriceAlertListResponse,
  Quote,
  UpdatePriceAlertRequest,
} from "@/shared/schemas";
import { type PriceAlertRow, PriceAlertsRepository } from "./price-alerts.repository";

const NOT_FOUND = "Não encontramos esse alerta.";

function alreadyMet(
  symbol: string,
  direction: AlertDirection,
  priceCents: number,
  targetPriceCents: number,
): AppException {
  const price = formatBRL(priceCents);
  const target = formatBRL(targetPriceCents);
  const message =
    direction === "buy"
      ? `O preço atual de ${symbol} (${price}) já está igual ou abaixo do seu alvo de compra ` +
        `(${target}). Escolha um alvo menor que o preço atual.`
      : `O preço atual de ${symbol} (${price}) já está igual ou acima do seu alvo de venda ` +
        `(${target}). Escolha um alvo maior que o preço atual.`;
  return AppException.validation(message, [
    { path: "targetPriceCents", code: "condition_already_met", message },
  ]);
}

function toAlert(
  row: PriceAlertRow,
  quote: Quote | undefined,
  assetName: string | null,
): PriceAlert {
  const currentPriceCents = quote?.priceCents ?? null;
  const distance = alertDistance(currentPriceCents, row.targetPriceCents);
  return {
    id: row.id,
    symbol: row.symbol,
    assetName,
    direction: row.direction as AlertDirection,
    targetPriceCents: row.targetPriceCents,
    status: row.status as AlertStatus,
    currentPriceCents,
    quotedAt: quote?.quotedAt ?? null,
    distanceCents: distance?.distanceCents ?? null,
    distancePct: distance?.distancePct ?? null,
    triggeredAt: row.triggeredAt?.toISOString() ?? null,
    triggeredPriceCents: row.triggeredPriceCents,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Alertas de preço (compra ou venda) para qualquer ativo do catálogo. As respostas trazem o
 * preço atual e a distância até o alvo. Criar com a condição já satisfeita é recusado; sem
 * cotação no momento, aceita. O disparo é do worker (`PriceAlertsChecker`).
 */
@Injectable()
export class PriceAlertsService {
  constructor(
    private readonly database: Database,
    private readonly repository: PriceAlertsRepository,
    private readonly market: MarketService,
    private readonly plans: PlanLimitsService,
  ) {}

  async list(userId: string, query: PriceAlertListQuery): Promise<PriceAlertListResponse> {
    const [rows, activeCount, plan] = await Promise.all([
      this.database.withUser(userId, (tx) => this.repository.list(tx, userId, query.status)),
      this.database.withUser(userId, (tx) => this.repository.countActive(tx, userId)),
      this.plans.check(userId, PlanFeature.PRICE_ALERTS),
    ]);
    return { data: await this.views(userId, rows), limit: plan.limit, activeCount };
  }

  async get(userId: string, id: string): Promise<PriceAlert> {
    const row = await this.database.withUser(userId, (tx) => this.repository.find(tx, userId, id));
    if (!row) throw AppException.notFound(NOT_FOUND);
    return (await this.views(userId, [row]))[0]!;
  }

  async create(
    userId: string,
    body: CreatePriceAlertRequest,
    now = new Date(),
  ): Promise<PriceAlert> {
    const plan = await this.plans.check(userId, PlanFeature.PRICE_ALERTS);
    if (!plan.allowed) throw AppException.planLimitReached(PlanFeature.PRICE_ALERTS);
    const asset = (await this.market.findAssets(userId, [body.symbol])).get(body.symbol);
    if (!asset) {
      const message = "Não encontramos esse ativo.";
      throw AppException.validation(message, [{ path: "symbol", code: "custom", message }]);
    }
    const quote = await this.quoteOf(userId, body.symbol, now);
    this.assertNotMet(body.symbol, body.direction, quote, body.targetPriceCents);

    const row = await this.database.withUser(userId, async (tx) => {
      if (plan.limit !== null) {
        await this.repository.lockUserAlerts(tx, userId);
        if ((await this.repository.countActive(tx, userId)) >= plan.limit) {
          throw AppException.planLimitReached(PlanFeature.PRICE_ALERTS);
        }
      }
      return this.repository.insert(tx, userId, body);
    });
    return toAlert(row, quote, asset.name);
  }

  /** Muda direção ou alvo de um alerta ativo. Disparado não volta a valer: crie outro. */
  async update(
    userId: string,
    id: string,
    body: UpdatePriceAlertRequest,
    now = new Date(),
  ): Promise<PriceAlert> {
    const current = await this.database.withUser(userId, (tx) =>
      this.repository.find(tx, userId, id),
    );
    if (!current) throw AppException.notFound(NOT_FOUND);
    if (current.status !== "active") {
      throw AppException.conflict("Este alerta já disparou. Crie um alerta novo.");
    }
    const direction = body.direction ?? (current.direction as AlertDirection);
    const targetPriceCents = body.targetPriceCents ?? current.targetPriceCents;
    const quote = await this.quoteOf(userId, current.symbol, now);
    this.assertNotMet(current.symbol, direction, quote, targetPriceCents);

    const row = await this.database.withUser(userId, async (tx) => {
      const locked = await this.repository.lock(tx, userId, id);
      if (!locked) throw AppException.notFound(NOT_FOUND);
      const updated = await this.repository.update(tx, userId, id, { direction, targetPriceCents });
      if (!updated) throw AppException.conflict("Este alerta já disparou. Crie um alerta novo.");
      return updated;
    });
    return (await this.views(userId, [row]))[0]!;
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.database.withUser(userId, (tx) =>
      this.repository.remove(tx, userId, id),
    );
    if (!deleted) throw AppException.notFound(NOT_FOUND);
  }

  private assertNotMet(
    symbol: string,
    direction: AlertDirection,
    quote: Quote | undefined,
    targetPriceCents: number,
  ): void {
    const price = quote?.priceCents ?? null;
    if (price !== null && isAlertConditionMet(direction, price, targetPriceCents)) {
      throw alreadyMet(symbol, direction, price, targetPriceCents);
    }
  }

  private async quoteOf(userId: string, symbol: string, now: Date): Promise<Quote | undefined> {
    const { data } = await this.market.getQuotes(userId, [symbol], now);
    return data[0];
  }

  private async views(userId: string, rows: PriceAlertRow[]): Promise<PriceAlert[]> {
    if (rows.length === 0) return [];
    const symbols = [...new Set(rows.map((row) => row.symbol))];
    const [assets, quotes] = await Promise.all([
      this.market.findAssets(userId, symbols),
      this.market.getQuotes(userId, symbols),
    ]);
    const bySymbol = new Map(quotes.data.map((quote) => [quote.symbol, quote]));
    return rows.map((row) =>
      toAlert(row, bySymbol.get(row.symbol), assets.get(row.symbol)?.name ?? null),
    );
  }
}
