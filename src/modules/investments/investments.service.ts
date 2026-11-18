import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import { BelongingsTotals } from "@/modules/belongings/belongings-totals.service";
import {
  type CurrentProfileTarget,
  InvestorProfileService,
} from "@/modules/investor-profile/investor-profile.service";
import { MarketService } from "@/modules/market/market.service";
import {
  ForeignAssetsService,
  PricesService,
  type QuoteInBrl,
  UsQuotesLicense,
  toBrlCents,
} from "@/modules/market/prices";
import { isUsMicCode } from "@/integrations";
import { addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { dec } from "@/shared/finance";
import {
  ASSET_CLASSES,
  ASSET_CLASS_LABELS,
  type AssetClass,
  type CashFlow,
  INSTRUMENT_DEFAULTS,
  INSTRUMENT_LABELS,
  type InstrumentType,
  type PortfolioValuation,
  type PositionForValuation,
  QUOTED_INSTRUMENTS,
  type QuoteForValuation,
  type ValuePoint,
  applyMovement,
  applyOriginalAverage,
  compareAllocation,
  exceedsAmountLimit,
  findDuplicatePairs,
  flowSign,
  isManualValueStale,
  portfolioEvolution,
  previewWarnings,
  quoteKey,
  valuePortfolio,
} from "@/shared/portfolio";
import type {
  AllocationResponse,
  CreateMovementRequest,
  DuplicatePositionsResponse,
  CreatePositionRequest,
  EvolutionQuery,
  EvolutionResponse,
  ExposureResponse,
  InvestmentSummaryResponse,
  MovementResponse,
  Position,
  PositionListQuery,
  PositionListResponse,
  PositionPreviewResponse,
  UpdatePositionRequest,
} from "@/shared/schemas";
import {
  type MovementRow,
  type NewPosition,
  InvestmentsRepository,
  NO_PROVIDER_DETAILS,
  type PositionRow,
} from "./investments.repository";

/** Tickers que o catálogo conhece mas que não dá para ter em carteira. */
const NOT_HOLDABLE = new Set(["index"]);
/** Instrumentos que podem ter ticker (os cotados e fundo listado). */
const TICKER_INSTRUMENTS: ReadonlySet<InstrumentType> = new Set([...QUOTED_INSTRUMENTS, "fund"]);

const COUNTRY_LABELS = { brazil: "Brasil", abroad: "Exterior", unknown: "Sem país definido" };

type Issue = { path: string; code: string; message: string };

function invalid(path: string, message: string): AppException {
  return AppException.validation(message, [{ path, code: "custom", message }]);
}

/** Recusa a posição que passa do teto por posição, em vez de estourar o `bigint` no banco. */
function assertWithinLimit(
  position: { quantity: string; averagePriceCents: number; manualValueCents: number | null },
  path: string,
): void {
  if (exceedsAmountLimit(position)) {
    throw invalid(path, "O valor da posição passa do limite de R$ 100 bilhões.");
  }
}

function forValuation(row: PositionRow): PositionForValuation {
  return {
    id: row.id,
    assetClass: row.assetClass as AssetClass,
    quantity: row.quantity,
    averagePriceCents: row.averagePriceCents,
    symbol: row.symbol,
    micCode: row.micCode,
    manualValueCents: row.manualValueCents,
    manualValueDate: row.manualValueDate,
    marketValueCents: row.marketValueCents,
    marketValueOn: row.marketValueOn,
    country: row.country,
  };
}

interface Quotes {
  forValuation: Map<string, QuoteForValuation | null>;
  /** Cotação em centavos de real da posição (B3 pelo ticker; EUA já convertida). */
  priceOf: (row: Pick<PositionRow, "symbol" | "micCode">) => number | null;
  /** Ativos dos EUA: cotação em US$ e câmbio, pela chave `quoteKey`. */
  foreign: Map<string, QuoteInBrl | null>;
}

/** Ativos dos EUA que podem virar posição (o catálogo da Twelve Data tem mais tipos). */
const US_INSTRUMENTS: ReadonlySet<InstrumentType> = new Set(["stock", "etf"]);

interface Loaded {
  rows: PositionRow[];
  quotes: Quotes;
  valuation: PortfolioValuation;
}

/**
 * Carteira de investimentos com cadastro manual: CRUD de posições, aportes e resgates,
 * prévia do efeito na alocação, resumo, evolução, alocação × perfil e exposição por país.
 * Bens entram no patrimônio total do resumo, nunca na alocação.
 */
@Injectable()
export class InvestmentsService {
  constructor(
    private readonly database: Database,
    private readonly repository: InvestmentsRepository,
    private readonly market: MarketService,
    private readonly profile: InvestorProfileService,
    private readonly belongings: BelongingsTotals,
    private readonly prices: PricesService,
    private readonly foreignAssets: ForeignAssetsService,
    private readonly license: UsQuotesLicense,
  ) {}

  async list(
    userId: string,
    query: PositionListQuery,
    now = new Date(),
  ): Promise<PositionListResponse> {
    const loaded = await this.load(userId, now);
    const today = dayKeyInSaoPaulo(now);
    const positions = sortPositions(this.views(loaded, today), query);
    if (query.groupBy === "none") return { groupBy: "none", data: positions, groups: null };

    const groups = loaded.valuation.byClass
      .filter((group) => positions.some((p) => p.assetClass === group.assetClass))
      .map((group) => ({
        assetClass: group.assetClass,
        label: ASSET_CLASS_LABELS[group.assetClass],
        valueCents: group.valueCents,
        pct: group.pct,
        positions: positions.filter((p) => p.assetClass === group.assetClass),
      }));
    const direction = query.order === "asc" ? 1 : -1;
    // Grupo não tem retorno próprio: ordena por valor (igual a ordenar por %).
    groups.sort((a, b) => direction * (a.valueCents - b.valueCents));
    return { groupBy: "class", data: positions, groups };
  }

  async get(userId: string, id: string, now = new Date()): Promise<Position> {
    const loaded = await this.load(userId, now);
    const view = this.views(loaded, dayKeyInSaoPaulo(now)).find((p) => p.id === id);
    if (!view) throw AppException.notFound("Não encontramos essa posição.");
    return view;
  }

  async create(userId: string, body: CreatePositionRequest, now = new Date()): Promise<Position> {
    const values = await this.resolveNew(userId, body, now);
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.insertPosition(tx, userId, values),
    );
    return this.get(userId, row.id, now);
  }

  /** Correção da posição: muda os dados sem gravar aporte nem resgate. */
  async update(
    userId: string,
    id: string,
    body: UpdatePositionRequest,
    now = new Date(),
  ): Promise<Position> {
    const today = dayKeyInSaoPaulo(now);
    await this.database.withUser(userId, async (tx) => {
      const row = await this.repository.lockPosition(tx, userId, id);
      if (!row) throw AppException.notFound("Não encontramos essa posição.");
      const patch: Partial<NewPosition> = {};
      if (body.name !== undefined) patch.name = body.name;
      if (body.assetClass !== undefined) patch.assetClass = body.assetClass;
      if (body.risk !== undefined) patch.risk = body.risk;
      if (body.country !== undefined) patch.country = body.country;
      if (body.quantity !== undefined) patch.quantity = body.quantity;
      if (body.averagePriceCents !== undefined) patch.averagePriceCents = body.averagePriceCents;
      if (body.manualValueCents === null) {
        if (!row.symbol) {
          throw invalid("manualValueCents", "Ativo sem cotação precisa de um valor informado.");
        }
        patch.manualValueCents = null;
        patch.manualValueDate = null;
      } else if (body.manualValueCents !== undefined) {
        patch.manualValueCents = body.manualValueCents;
        patch.manualValueDate = body.manualValueDate ?? today;
      } else if (body.manualValueDate !== undefined) {
        if (row.manualValueCents === null) {
          throw invalid("manualValueDate", "Informe o valor junto com a data.");
        }
        patch.manualValueDate = body.manualValueDate;
      }
      if (patch.manualValueDate && patch.manualValueDate > today) {
        throw invalid("manualValueDate", "A data do valor não pode ser futura.");
      }
      assertWithinLimit({ ...row, ...patch }, "quantity");
      await this.repository.updatePosition(tx, userId, id, patch);
    });
    return this.get(userId, id, now);
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.database.withUser(userId, (tx) =>
      this.repository.deletePosition(tx, userId, id),
    );
    if (!deleted) throw AppException.notFound("Não encontramos essa posição.");
  }

  /**
   * Pares de posição duplicada: um cadastro manual igual a uma posição do Open Finance (a
   * carteira conta as duas). Só aponta; a pessoa decide entre excluir o manual e mantê-lo.
   */
  async duplicates(userId: string, now = new Date()): Promise<DuplicatePositionsResponse> {
    const loaded = await this.load(userId, now);
    const pairs = findDuplicatePairs(
      loaded.rows.map((row) => ({
        id: row.id,
        source: row.source as "manual" | "malvo",
        instrumentType: row.instrumentType,
        name: row.name,
        symbol: row.symbol,
        micCode: row.micCode,
        issuer: row.issuer,
        maturesOn: row.maturesOn,
        keptSeparate: row.keptSeparateAt !== null,
      })),
    );
    if (pairs.length === 0) return { data: [] };
    const views = new Map(this.views(loaded, dayKeyInSaoPaulo(now)).map((v) => [v.id, v]));
    return {
      data: pairs.map((pair) => ({
        manual: views.get(pair.manualId)!,
        openFinance: views.get(pair.openFinanceId)!,
      })),
    };
  }

  /** "São investimentos diferentes": o cadastro manual para de aparecer como duplicado. */
  async keepSeparate(userId: string, id: string, now = new Date()): Promise<void> {
    await this.database.withUser(userId, async (tx) => {
      const row = await this.repository.lockPosition(tx, userId, id);
      if (!row) throw AppException.notFound("Não encontramos essa posição.");
      if (row.source !== "manual") {
        throw AppException.conflict("Só o cadastro manual pode ser mantido separado.");
      }
      await this.repository.updatePosition(tx, userId, id, { keptSeparateAt: now });
    });
  }

  /** Aporte ou resgate: atualiza quantidade e preço médio e grava o evento, na mesma transação. */
  async addMovement(
    userId: string,
    id: string,
    body: CreateMovementRequest,
    now = new Date(),
  ): Promise<MovementResponse> {
    const today = dayKeyInSaoPaulo(now);
    if (body.occurredOn > today) {
      throw invalid("occurredOn", "A data da movimentação não pode ser futura.");
    }
    // Valor em US$ (posição dos EUA): o câmbio do dia sai antes da transação, que trava a linha.
    let usdAmountCents: number | null = null;
    if (body.originalAmount !== undefined) {
      if (body.amountCents !== undefined) {
        throw invalid("amountCents", "Informe o valor em reais ou em US$, não os dois.");
      }
      const fx = await this.prices.fxOn(body.occurredOn, now);
      usdAmountCents = toBrlCents(body.originalAmount, "USD", fx);
      if (usdAmountCents === null) {
        throw AppException.upstreamUnavailable(
          "Não conseguimos o dólar do dia da movimentação. Tente de novo mais tarde.",
        );
      }
    }
    const movement = await this.database.withUser(userId, async (tx) => {
      const row = await this.repository.lockPosition(tx, userId, id);
      if (!row) throw AppException.notFound("Não encontramos essa posição.");
      if (row.symbol && body.quantity === undefined) {
        throw invalid("quantity", "Informe a quantidade: este ativo tem cotação.");
      }
      if (row.micCode && body.originalAmount === undefined) {
        throw invalid("originalAmount", "Informe o valor em US$: a posição é dos EUA.");
      }
      if (!row.micCode && body.originalAmount !== undefined) {
        throw invalid("originalAmount", "Valor em US$ só para posição dos EUA.");
      }
      const amountCents = usdAmountCents ?? body.amountCents;
      if (amountCents === undefined) throw invalid("amountCents", "Informe o valor.");
      const result = applyMovement(
        {
          quantity: row.quantity,
          averagePriceCents: row.averagePriceCents,
          manualValueCents: row.manualValueCents,
          manualValueDate: row.manualValueDate,
        },
        {
          kind: body.kind,
          amountCents,
          quantity: body.quantity ?? null,
          occurredOn: body.occurredOn,
        },
      );
      if (!result.ok) {
        const messages = {
          quantity_exceeds: ["quantity", "A quantidade resgatada é maior que a da posição."],
          amount_exceeds: [
            "amountCents",
            "O valor resgatado é maior que o valor atual da posição.",
          ],
          no_base: ["quantity", "A posição está zerada: informe a quantidade."],
        } as const;
        const [path, message] = messages[result.reason];
        throw invalid(path, message);
      }
      assertWithinLimit(result.position, "amountCents");
      const originalAveragePrice =
        row.originalAveragePrice !== null && body.originalAmount !== undefined
          ? applyOriginalAverage(
              { quantity: row.quantity, originalAveragePrice: row.originalAveragePrice },
              { kind: body.kind, quantity: body.quantity!, originalAmount: body.originalAmount },
            )
          : row.originalAveragePrice;
      await this.repository.updatePosition(tx, userId, id, {
        ...result.position,
        originalAveragePrice,
      });
      return this.repository.insertMovement(tx, userId, {
        positionId: id,
        kind: body.kind,
        amountCents,
        quantity: body.quantity ?? null,
        occurredOn: body.occurredOn,
      });
    });
    return { movement: toMovement(movement), position: await this.get(userId, id, now) };
  }

  /** Efeito de uma posição nova na alocação, sem gravar nada. */
  async preview(
    userId: string,
    body: CreatePositionRequest,
    now = new Date(),
  ): Promise<PositionPreviewResponse> {
    const values = await this.resolveNew(userId, body, now);
    const [loaded, target] = await Promise.all([this.load(userId, now), this.target(userId)]);
    const today = dayKeyInSaoPaulo(now);
    const draft: PositionRow = {
      ...values,
      ...NO_PROVIDER_DETAILS,
      id: "00000000-0000-0000-0000-000000000000",
      userId,
      symbol: values.symbol ?? null,
      manualValueCents: values.manualValueCents ?? null,
      manualValueDate: values.manualValueDate ?? null,
      country: values.country ?? null,
      keptSeparateAt: null,
      micCode: values.micCode ?? null,
      currency: values.currency ?? "BRL",
      originalAveragePrice: values.originalAveragePrice ?? null,
      source: "manual",
      externalId: null,
      createdAt: now,
      updatedAt: now,
    };
    const quotes = draft.symbol ? await this.quotes(userId, [draft], now) : loaded.quotes;
    const merged = new Map([...loaded.quotes.forValuation, ...quotes.forValuation]);
    const after = valuePortfolio([...loaded.rows, draft].map(forValuation), merged);
    const beforeItems = compareAllocation(
      classValues(loaded.valuation),
      target?.targetAllocation ?? null,
    );
    const afterItems = compareAllocation(classValues(after), target?.targetAllocation ?? null);
    const warnings = previewWarnings(beforeItems, afterItems);
    const valued = after.positions[after.positions.length - 1]!;
    const {
      id: _id,
      createdAt: _c,
      updatedAt: _u,
      ...position
    } = toView(draft, valued, quotes, today);
    return {
      position,
      profile: target?.profile ?? null,
      before: beforeItems,
      after: afterItems,
      misaligned: warnings.length > 0,
      warnings,
    };
  }

  async summary(userId: string, now = new Date()): Promise<InvestmentSummaryResponse> {
    const today = dayKeyInSaoPaulo(now);
    const year = Number(today.slice(0, 4));
    const [loaded, extras] = await Promise.all([
      this.load(userId, now),
      this.database.withUser(userId, async (tx) => ({
        movements: await this.repository.sumMovements(tx, userId, `${year}-01-01`, today),
        belongings: await this.belongings.of(tx, userId),
      })),
    ]);
    const { valuation } = loaded;
    return {
      investedCents: valuation.valueCents,
      costCents: valuation.costCents,
      gainCents: valuation.gainCents,
      returnPct: valuation.returnPct,
      unvaluedPositions: valuation.unvaluedPositions,
      year,
      contributionsYearCents: extras.movements.contributionCents,
      redemptionsYearCents: extras.movements.redemptionCents,
      dividendsYearCents: null,
      belongings: extras.belongings,
      totalNetWorthCents: valuation.valueCents + extras.belongings.netCents,
    };
  }

  async evolution(
    userId: string,
    query: EvolutionQuery,
    now = new Date(),
  ): Promise<EvolutionResponse> {
    const today = dayKeyInSaoPaulo(now);
    const from =
      query.period === "6m"
        ? addMonthsToDayKey(today, -6)
        : query.period === "12m"
          ? addMonthsToDayKey(today, -12)
          : null;
    const [snapshots, loaded] = await Promise.all([
      this.database.withUser(userId, (tx) => this.repository.listSnapshots(tx, userId, from)),
      this.load(userId, now),
    ]);
    const points: ValuePoint[] = snapshots
      .filter((s) => s.snapshotDate < today)
      .map((s) => ({ date: s.snapshotDate, valueCents: s.investedValueCents }));
    // O dia de hoje sai da avaliação ao vivo (a foto do dia é gravada à noite).
    if (loaded.rows.length > 0 || points.length > 0) {
      points.push({ date: today, valueCents: loaded.valuation.valueCents });
    }
    if (points.length === 0) {
      return {
        period: query.period,
        from: null,
        to: null,
        returnPct: null,
        cdiPct: null,
        points: [],
      };
    }
    const start = points[0]!.date;
    const [movements, cdi] = await Promise.all([
      this.database.withUser(userId, (tx) =>
        this.repository.listMovements(tx, userId, start, today),
      ),
      this.market.cdiDailySince(start, now),
    ]);
    const flows: CashFlow[] = movements
      .filter((m) => flowSign(m.kind) !== 0)
      .map((m) => ({ date: m.occurredOn, amountCents: flowSign(m.kind) * m.amountCents }));
    const evolution = portfolioEvolution(points, flows, cdi);
    const last = evolution[evolution.length - 1]!;
    return {
      period: query.period,
      from: start,
      to: last.date,
      returnPct: evolution.length > 1 ? last.returnPct : null,
      cdiPct: evolution.length > 1 ? last.cdiPct : null,
      points: evolution,
    };
  }

  async allocation(userId: string, now = new Date()): Promise<AllocationResponse> {
    const [loaded, target] = await Promise.all([this.load(userId, now), this.target(userId)]);
    return {
      profile: target?.profile ?? null,
      investedCents: loaded.valuation.valueCents,
      unvaluedPositions: loaded.valuation.unvaluedPositions,
      items: compareAllocation(classValues(loaded.valuation), target?.targetAllocation ?? null),
    };
  }

  async exposure(userId: string, now = new Date()): Promise<ExposureResponse> {
    const { valuation } = await this.load(userId, now);
    return {
      investedCents: valuation.valueCents,
      items: valuation.byCountry.map((item) => ({
        group: item.group,
        label: COUNTRY_LABELS[item.group],
        valueCents: item.valueCents,
        pct: item.pct,
      })),
    };
  }

  /** Patrimônio investido para outros módulos (ex.: simulador). */
  async investedValue(userId: string, now = new Date()): Promise<PortfolioValuation> {
    return (await this.load(userId, now)).valuation;
  }

  private target(userId: string): Promise<CurrentProfileTarget | null> {
    return this.database.withUser(userId, (tx) => this.profile.getCurrentTarget(tx, userId));
  }

  private async load(userId: string, now: Date): Promise<Loaded> {
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.listPositions(tx, userId),
    );
    const quotes = await this.quotes(userId, rows, now);
    return { rows, quotes, valuation: valuePortfolio(rows.map(forValuation), quotes.forValuation) };
  }

  /**
   * Cotações das posições com ticker: B3 pelo catálogo (Brapi); EUA pelo roteador de preços,
   * já em reais pelo câmbio do momento. Chave: `quoteKey(ticker, MIC)`.
   */
  private async quotes(
    userId: string,
    rows: Array<Pick<PositionRow, "symbol" | "micCode">>,
    now: Date,
  ): Promise<Quotes> {
    const prices = new Map<string, number | null>();
    const forValuation = new Map<string, QuoteForValuation | null>();
    const foreign = new Map<string, QuoteInBrl | null>();
    const domestic = [
      ...new Set(rows.flatMap((row) => (row.symbol && !row.micCode ? [row.symbol] : []))),
    ];
    const abroad = rows.flatMap((row) =>
      row.symbol && row.micCode ? [{ symbol: row.symbol, micCode: row.micCode }] : [],
    );
    if (domestic.length > 0) {
      const { data } = await this.market.getQuotes(userId, domestic, now);
      for (const quote of data) {
        prices.set(quote.symbol, quote.priceCents);
        forValuation.set(quote.symbol, {
          priceCents: quote.priceCents,
          quotedOn: quote.quotedAt ? dayKeyInSaoPaulo(quote.quotedAt) : null,
        });
      }
    }
    if (abroad.length > 0) {
      for (const [key, found] of await this.prices.quotesInBrl(userId, abroad, now)) {
        foreign.set(key, found);
        const priceCents = found?.priceBrlCents ?? null;
        prices.set(key, priceCents);
        forValuation.set(key, {
          priceCents,
          quotedOn: found?.quote.asOf ? dayKeyInSaoPaulo(found.quote.asOf) : null,
        });
      }
    }
    return {
      forValuation,
      foreign,
      priceOf: (row) =>
        row.symbol ? (prices.get(quoteKey(row.symbol, row.micCode)) ?? null) : null,
    };
  }

  private views(loaded: Loaded, today: string): Position[] {
    const byId = new Map(loaded.valuation.positions.map((p) => [p.id, p]));
    return loaded.rows.map((row) => toView(row, byId.get(row.id)!, loaded.quotes, today));
  }

  /** Aplica os padrões do instrumento e as regras de cadastro. */
  private async resolveNew(
    userId: string,
    body: CreatePositionRequest,
    now: Date,
  ): Promise<NewPosition> {
    const today = dayKeyInSaoPaulo(now);
    const defaults = INSTRUMENT_DEFAULTS[body.instrumentType];
    const issues: Issue[] = [];
    const add = (path: string, message: string) => issues.push({ path, code: "custom", message });

    let name = body.name;
    let averagePriceCents = body.averagePriceCents;
    let listing: Pick<
      NewPosition,
      "micCode" | "currency" | "originalAveragePrice" | "purchasedOn" | "country"
    > | null = null;
    if (body.micCode !== undefined) {
      const resolved = await this.resolveUsListing(userId, body, today, now, add);
      if (resolved) {
        name ??= resolved.name;
        averagePriceCents = resolved.averagePriceCents;
        listing = resolved.listing;
      }
    } else {
      if (body.originalAveragePrice !== undefined) {
        add(
          "originalAveragePrice",
          "Preço em US$ só para ativo dos EUA: informe a bolsa (micCode).",
        );
      }
      if (averagePriceCents === undefined) add("averagePriceCents", "Informe o preço médio.");
      if (body.symbol) {
        if (!TICKER_INSTRUMENTS.has(body.instrumentType)) {
          add(
            "symbol",
            `${INSTRUMENT_LABELS[body.instrumentType]} não tem ticker: deixe o campo vazio.`,
          );
        } else {
          const asset = (await this.market.findAssets(userId, [body.symbol])).get(body.symbol);
          if (!asset) add("symbol", "Não encontramos esse ativo.");
          else if (NOT_HOLDABLE.has(asset.assetType))
            add("symbol", "Índices não podem virar posição.");
          else if (asset.assetType !== body.instrumentType) {
            add(
              "instrumentType",
              `${body.symbol} é ${INSTRUMENT_LABELS[asset.assetType as InstrumentType].toLowerCase()} no catálogo.`,
            );
          }
          name ??= asset?.name;
        }
      } else if (QUOTED_INSTRUMENTS.has(body.instrumentType)) {
        add("symbol", "Informe o ticker do ativo.");
      }
    }
    if (!body.symbol && body.manualValueCents === undefined) {
      add("manualValueCents", "Informe o valor atual: este ativo não tem cotação.");
    }
    if (body.manualValueDate !== undefined && body.manualValueCents === undefined) {
      add("manualValueDate", "Informe o valor junto com a data.");
    }
    if (body.manualValueDate && body.manualValueDate > today) {
      add("manualValueDate", "A data do valor não pode ser futura.");
    }
    if (!name) add("name", "Informe o nome da posição.");
    const assetClass = body.assetClass ?? defaults.assetClass;
    if (!assetClass) add("assetClass", "Escolha a classe do ativo.");
    const risk = body.risk ?? defaults.risk;
    if (!risk) add("risk", "Escolha o risco do ativo.");

    if (issues.length > 0) throw AppException.validation(issues[0]!.message, issues);
    assertWithinLimit(
      {
        quantity: body.quantity,
        averagePriceCents: averagePriceCents!,
        manualValueCents: body.manualValueCents ?? null,
      },
      "quantity",
    );
    return {
      assetClass: assetClass!,
      instrumentType: body.instrumentType,
      name: name!,
      symbol: body.symbol ?? null,
      risk: risk!,
      quantity: body.quantity,
      averagePriceCents: averagePriceCents!,
      manualValueCents: body.manualValueCents ?? null,
      manualValueDate: body.manualValueCents === undefined ? null : (body.manualValueDate ?? today),
      country: body.country === undefined ? defaults.country : body.country,
      ...listing,
      source: "manual",
      externalId: null,
    };
  }

  /**
   * Ativo dos EUA: confere a bolsa, a licença dos dados e o ticker (busca no worker) e converte o
   * preço médio em US$ para reais pelo dólar do dia da compra. Problema de cadastro vai para
   * `add`; sem o câmbio do dia, 503 (não dá para calcular o custo sem inventar).
   */
  private async resolveUsListing(
    userId: string,
    body: CreatePositionRequest,
    today: string,
    now: Date,
    add: (path: string, message: string) => void,
  ): Promise<{
    name: string;
    averagePriceCents: number;
    listing: Pick<
      NewPosition,
      "micCode" | "currency" | "originalAveragePrice" | "purchasedOn" | "country"
    >;
  } | null> {
    const problems = { count: 0 };
    const check = (ok: boolean, path: string, message: string) => {
      if (!ok) {
        problems.count += 1;
        add(path, message);
      }
    };
    const micCode = body.micCode!;
    check(
      isUsMicCode(micCode),
      "micCode",
      "Por enquanto cotamos só as bolsas dos EUA (XNAS, XNYS, ARCX, BATS, XASE).",
    );
    check(
      this.license.allows(userId),
      "micCode",
      "Ativos dos EUA ainda não estão liberados para a sua conta.",
    );
    check(
      US_INSTRUMENTS.has(body.instrumentType),
      "instrumentType",
      "Nos EUA, cadastre ações ou ETFs.",
    );
    check(body.symbol !== undefined, "symbol", "Informe o ticker do ativo.");
    check(
      body.originalAveragePrice !== undefined,
      "originalAveragePrice",
      "Informe o preço médio em US$.",
    );
    check(
      body.averagePriceCents === undefined,
      "averagePriceCents",
      "Para ativo dos EUA, informe o preço médio em US$: o em reais é calculado.",
    );
    check(
      body.purchasedOn !== undefined,
      "purchasedOn",
      "Informe o dia da compra: o preço médio em reais usa o dólar desse dia.",
    );
    check(
      !body.purchasedOn || body.purchasedOn <= today,
      "purchasedOn",
      "A data da compra não pode ser futura.",
    );
    if (problems.count > 0) return null;

    const symbol = body.symbol!;
    const asset = await this.foreignAssets.find(symbol, micCode);
    if (!asset) {
      add("symbol", "Não encontramos esse ativo nessa bolsa dos EUA.");
      return null;
    }
    if (asset.instrumentType !== body.instrumentType) {
      add(
        "instrumentType",
        `${symbol} é ${INSTRUMENT_LABELS[asset.instrumentType as InstrumentType].replace(/^Ação$/, "ação")} na bolsa.`,
      );
      return null;
    }
    const fx = await this.prices.fxOn(body.purchasedOn!, now);
    const averagePriceCents = toBrlCents(body.originalAveragePrice!, asset.currency, fx);
    if (averagePriceCents === null) {
      throw AppException.upstreamUnavailable(
        "Não conseguimos o dólar do dia da compra. Tente de novo mais tarde.",
      );
    }
    return {
      name: asset.name,
      averagePriceCents,
      listing: {
        micCode,
        currency: asset.currency,
        originalAveragePrice: dec(body.originalAveragePrice!).toFixed(),
        purchasedOn: body.purchasedOn!,
        country: "US",
      },
    };
  }
}

/** Patrimônio investido por classe (fora: bens). */
function classValues(valuation: PortfolioValuation): Record<AssetClass, number> {
  return Object.fromEntries(
    ASSET_CLASSES.map((c) => [c, valuation.byClass.find((b) => b.assetClass === c)!.valueCents]),
  ) as Record<AssetClass, number>;
}

function toView(
  row: PositionRow,
  valued: PortfolioValuation["positions"][number],
  quotes: Quotes,
  today: string,
): Position {
  const priceCents = quotes.priceOf(row);
  const foreign =
    row.symbol && row.micCode ? quotes.foreign.get(quoteKey(row.symbol, row.micCode)) : null;
  const originalPrice = foreign?.quote.price ?? null;
  return {
    id: row.id,
    assetClass: row.assetClass as AssetClass,
    instrumentType: row.instrumentType as InstrumentType,
    name: row.name,
    symbol: row.symbol,
    risk: row.risk as Position["risk"],
    quantity: dec(row.quantity).toFixed(),
    averagePriceCents: row.averagePriceCents,
    costCents: valued.costCents,
    priceCents,
    valueCents: valued.valueCents,
    valuationSource: valued.valuationSource,
    valuedOn: valued.valuedOn,
    manualValueCents: row.manualValueCents,
    manualValueDate: row.manualValueDate,
    manualValueStale: isManualValueStale(row.manualValueDate, today),
    gainCents: valued.gainCents,
    returnPct: valued.returnPct,
    portfolioPct: valued.portfolioPct,
    country: row.country,
    micCode: row.micCode,
    currency: row.currency,
    originalAveragePrice:
      row.originalAveragePrice === null ? null : dec(row.originalAveragePrice).toFixed(),
    originalPrice,
    originalValue:
      originalPrice === null ? null : dec(row.quantity).times(originalPrice).toFixed(2),
    fx: foreign?.fx
      ? {
          pair: foreign.fx.pair,
          rate: foreign.fx.rate,
          date: foreign.fx.date,
          kind: foreign.fx.kind,
        }
      : null,
    source: row.source as Position["source"],
    externalId: row.externalId,
    issuer: row.issuer,
    issuedOn: row.issuedOn,
    purchasedOn: row.purchasedOn,
    maturesOn: row.maturesOn,
    ratePct: row.ratePct === null ? null : dec(row.ratePct).toFixed(),
    rateIndex: row.rateIndex as Position["rateIndex"],
    fixedAnnualRatePct:
      row.fixedAnnualRatePct === null ? null : dec(row.fixedAnnualRatePct).toFixed(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMovement(row: MovementRow): MovementResponse["movement"] {
  return {
    id: row.id,
    positionId: row.positionId,
    kind: row.kind as MovementResponse["movement"]["kind"],
    amountCents: row.amountCents,
    quantity: row.quantity === null ? null : dec(row.quantity).toFixed(),
    occurredOn: row.occurredOn,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Ordena; sem valor (ou sem retorno) fica sempre no fim. Empate: nome. */
function sortPositions(positions: Position[], query: PositionListQuery): Position[] {
  const key = (p: Position): number | null =>
    query.sortBy === "value"
      ? p.valueCents
      : query.sortBy === "portfolio_pct"
        ? p.portfolioPct === null
          ? null
          : Number(p.portfolioPct)
        : p.returnPct === null
          ? null
          : Number(p.returnPct);
  const direction = query.order === "asc" ? 1 : -1;
  return [...positions].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka === null && kb === null) return a.name.localeCompare(b.name, "pt-BR");
    if (ka === null) return 1;
    if (kb === null) return -1;
    return ka === kb ? a.name.localeCompare(b.name, "pt-BR") : direction * (ka - kb);
  });
}
