import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { Database } from "@/infra/database";
import { isUsMicCode } from "@/integrations";
import { MarketService } from "@/modules/market/market.service";
import {
  B3_MIC_CODE,
  ForeignAssetsService,
  PricesService,
  UsQuotesLicense,
  priceKey,
  toMinorUnits,
} from "@/modules/market/prices";
import { formatMoney } from "@/shared/money";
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
  UpdatePriceAlertRequest,
} from "@/shared/schemas";
import { type PriceAlertRow, PriceAlertsRepository } from "./price-alerts.repository";

const NOT_FOUND = "Não encontramos esse alerta.";

/** Ativo do alerta: ticker e bolsa (`null` = B3). */
interface Listing {
  symbol: string;
  micCode: string | null;
}

/** Preço atual na moeda do ativo, em centavos, e o momento dele. */
interface AlertQuote {
  priceCents: number | null;
  quotedAt: string | null;
}

function invalid(path: string, message: string): AppException {
  return AppException.validation(message, [{ path, code: "custom", message }]);
}

function alreadyMet(
  symbol: string,
  direction: AlertDirection,
  priceCents: number,
  targetPriceCents: number,
  currency: string,
): AppException {
  const price = formatMoney(priceCents, currency);
  const target = formatMoney(targetPriceCents, currency);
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
  quote: AlertQuote | undefined,
  assetName: string | null,
): PriceAlert {
  const currentPriceCents = quote?.priceCents ?? null;
  const distance = alertDistance(currentPriceCents, row.targetPriceCents);
  return {
    id: row.id,
    symbol: row.symbol,
    micCode: row.micCode,
    currency: row.currency,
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
 * Alertas de preço (compra ou venda) para qualquer ativo do catálogo da B3 ou listado nos EUA
 * (com `micCode`; alvo em dólar). As respostas trazem o preço atual e a distância até o alvo, na
 * moeda do ativo. Criar com a condição já satisfeita é recusado; sem
 * cotação no momento, aceita. O disparo é do worker (`PriceAlertsChecker`).
 */
@Injectable()
export class PriceAlertsService {
  constructor(
    private readonly database: Database,
    private readonly repository: PriceAlertsRepository,
    private readonly market: MarketService,
    private readonly plans: PlanLimitsService,
    private readonly prices: PricesService,
    private readonly foreignAssets: ForeignAssetsService,
    private readonly license: UsQuotesLicense,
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
    const listing: Listing = {
      symbol: body.symbol,
      micCode: body.micCode && body.micCode !== B3_MIC_CODE ? body.micCode : null,
    };
    const asset = await this.assetOf(userId, listing);
    const quote = await this.quoteOf(userId, listing, now);
    this.assertNotMet(body.symbol, body.direction, quote, body.targetPriceCents, asset.currency);

    const row = await this.database.withUser(userId, async (tx) => {
      if (plan.limit !== null) {
        await this.repository.lockUserAlerts(tx, userId);
        if ((await this.repository.countActive(tx, userId)) >= plan.limit) {
          throw AppException.planLimitReached(PlanFeature.PRICE_ALERTS);
        }
      }
      return this.repository.insert(tx, userId, {
        symbol: body.symbol,
        micCode: listing.micCode,
        currency: asset.currency,
        direction: body.direction,
        targetPriceCents: body.targetPriceCents,
      });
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
    const quote = await this.quoteOf(userId, current, now);
    this.assertNotMet(current.symbol, direction, quote, targetPriceCents, current.currency);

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
    quote: AlertQuote | undefined,
    targetPriceCents: number,
    currency: string,
  ): void {
    const price = quote?.priceCents ?? null;
    if (price !== null && isAlertConditionMet(direction, price, targetPriceCents)) {
      throw alreadyMet(symbol, direction, price, targetPriceCents, currency);
    }
  }

  /**
   * Ativo do alerta: o do catálogo da B3 ou, com bolsa dos EUA, o da busca da Twelve Data (pela
   * licença dos dados: com `dev`, só para os usuários liberados).
   */
  private async assetOf(
    userId: string,
    listing: Listing,
  ): Promise<{ name: string; currency: string }> {
    if (listing.micCode === null) {
      const asset = (await this.market.findAssets(userId, [listing.symbol])).get(listing.symbol);
      if (!asset) throw invalid("symbol", "Não encontramos esse ativo.");
      return { name: asset.name, currency: "BRL" };
    }
    if (!isUsMicCode(listing.micCode)) {
      throw invalid(
        "micCode",
        "Por enquanto cotamos só as bolsas dos EUA (XNAS, XNYS, ARCX, BATS, XASE).",
      );
    }
    if (!this.license.allows(userId)) {
      throw invalid("micCode", "Ativos dos EUA ainda não estão liberados para a sua conta.");
    }
    const asset = await this.foreignAssets.find(listing.symbol, listing.micCode);
    if (!asset) throw invalid("symbol", "Não encontramos esse ativo nessa bolsa dos EUA.");
    return { name: asset.name, currency: asset.currency };
  }

  private async quoteOf(
    userId: string,
    listing: Listing,
    now: Date,
  ): Promise<AlertQuote | undefined> {
    return (await this.quotesOf(userId, [listing], now)).get(
      priceKey(listing.symbol, listing.micCode),
    );
  }

  /** Preço atual de cada ativo na moeda dele (B3 pela Brapi; EUA pelo roteador de preços). */
  private async quotesOf(
    userId: string,
    listings: Listing[],
    now = new Date(),
  ): Promise<Map<string, AlertQuote>> {
    const result = new Map<string, AlertQuote>();
    const domestic = [...new Set(listings.filter((l) => !l.micCode).map((l) => l.symbol))];
    const abroad = listings.flatMap((l) =>
      l.micCode ? [{ symbol: l.symbol, micCode: l.micCode }] : [],
    );
    const [b3, us] = await Promise.all([
      domestic.length > 0 ? this.market.getQuotes(userId, domestic, now) : null,
      abroad.length > 0 ? this.prices.quotesInBrl(userId, abroad, now) : null,
    ]);
    for (const quote of b3?.data ?? []) {
      result.set(quote.symbol, { priceCents: quote.priceCents, quotedAt: quote.quotedAt });
    }
    for (const [key, found] of us ?? []) {
      result.set(key, {
        priceCents: toMinorUnits(found?.quote.price ?? null),
        quotedAt: found?.quote.asOf?.toISOString() ?? null,
      });
    }
    return result;
  }

  private async views(userId: string, rows: PriceAlertRow[]): Promise<PriceAlert[]> {
    if (rows.length === 0) return [];
    const domestic = [...new Set(rows.filter((row) => !row.micCode).map((row) => row.symbol))];
    const abroad = [
      ...new Map(
        rows.flatMap((row) =>
          row.micCode
            ? [
                [
                  priceKey(row.symbol, row.micCode),
                  { symbol: row.symbol, micCode: row.micCode },
                ] as const,
              ]
            : [],
        ),
      ).values(),
    ];
    const [assets, foreignNames, quotes] = await Promise.all([
      domestic.length > 0
        ? this.market.findAssets(userId, domestic)
        : new Map<string, { name: string }>(),
      Promise.all(
        abroad.map(async (listing) => {
          const asset = await this.foreignAssets.find(listing.symbol, listing.micCode);
          return [priceKey(listing.symbol, listing.micCode), asset?.name ?? null] as const;
        }),
      ),
      this.quotesOf(userId, rows),
    ]);
    const names = new Map<string, string | null>(foreignNames);
    return rows.map((row) => {
      const key = priceKey(row.symbol, row.micCode);
      const name = row.micCode ? (names.get(key) ?? null) : (assets.get(row.symbol)?.name ?? null);
      return toAlert(row, quotes.get(key), name);
    });
  }
}
