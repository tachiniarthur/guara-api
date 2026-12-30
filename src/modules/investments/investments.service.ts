import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import { BelongingsTotals } from "@/modules/belongings/belongings-totals.service";
import {
  type CurrentProfileTarget,
  InvestorProfileService,
} from "@/modules/investor-profile/investor-profile.service";
import { MarketService } from "@/modules/market/market.service";
import { PricesService, toBrlCents } from "@/modules/market/prices";
import { addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import {
  ASSET_CLASSES,
  ASSET_CLASS_LABELS,
  type AssetClass,
  type CashFlow,
  type PortfolioValuation,
  type ValuePoint,
  applyMovement,
  applyOriginalAverage,
  compareAllocation,
  findDuplicatePairs,
  flowSign,
  portfolioEvolution,
  previewWarnings,
} from "@/shared/portfolio";
import type {
  AllocationResponse,
  CreateMovementRequest,
  CreatePositionRequest,
  DuplicatePositionsResponse,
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
  InvestmentsRepository,
  NO_PROVIDER_DETAILS,
  type NewPosition,
  type PositionRow,
} from "./investments.repository";
import { type LoadedPortfolio, PortfolioLoader, valueRows } from "./portfolio-loader.service";
import { assertWithinLimit, invalidField } from "./position-errors";
import { PositionRegistration } from "./position-registration.service";
import { sortPositions, toMovement, toPosition } from "./position.mapper";

const COUNTRY_LABELS = { brazil: "Brasil", abroad: "Exterior", unknown: "Sem país definido" };

/** Até quantos meses atrás uma foto ainda serve de base para a variação do mês. */
const MONTH_CHANGE_BASELINE_MONTHS = 6;

/** Quantos meses cada período da evolução cobre; `null` = desde o início. */
const EVOLUTION_MONTHS: Record<EvolutionQuery["period"], number | null> = {
  "6m": 6,
  "12m": 12,
  all: null,
};

/** A carteira inteira, avaliada uma vez só. */
export interface PortfolioOverview {
  summary: InvestmentSummaryResponse;
  positions: PositionListResponse;
  allocation: AllocationResponse;
  duplicates: DuplicatePositionsResponse;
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
    private readonly portfolio: PortfolioLoader,
    private readonly registration: PositionRegistration,
  ) {}

  async list(
    userId: string,
    query: PositionListQuery,
    now = new Date(),
  ): Promise<PositionListResponse> {
    return listPositions(await this.portfolio.load(userId, now), query, dayKeyInSaoPaulo(now));
  }

  async get(userId: string, id: string, now = new Date()): Promise<Position> {
    const loaded = await this.portfolio.load(userId, now);
    const view = toPositions(loaded, dayKeyInSaoPaulo(now)).find((p) => p.id === id);
    if (!view) throw AppException.notFound("Não encontramos essa posição.");
    return view;
  }

  async create(userId: string, body: CreatePositionRequest, now = new Date()): Promise<Position> {
    const values = await this.registration.resolve(userId, body, now);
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
          throw invalidField(
            "manualValueCents",
            "Ativo sem cotação precisa de um valor informado.",
          );
        }
        patch.manualValueCents = null;
        patch.manualValueDate = null;
      } else if (body.manualValueCents !== undefined) {
        patch.manualValueCents = body.manualValueCents;
        patch.manualValueDate = body.manualValueDate ?? today;
      } else if (body.manualValueDate !== undefined) {
        if (row.manualValueCents === null) {
          throw invalidField("manualValueDate", "Informe o valor junto com a data.");
        }
        patch.manualValueDate = body.manualValueDate;
      }
      if (patch.manualValueDate && patch.manualValueDate > today) {
        throw invalidField("manualValueDate", "A data do valor não pode ser futura.");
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
    return listDuplicates(await this.portfolio.load(userId, now), dayKeyInSaoPaulo(now));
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
      throw invalidField("occurredOn", "A data da movimentação não pode ser futura.");
    }
    // Valor em US$ (posição dos EUA): o câmbio do dia sai antes da transação, que trava a linha.
    let usdAmountCents: number | null = null;
    if (body.originalAmount !== undefined) {
      if (body.amountCents !== undefined) {
        throw invalidField("amountCents", "Informe o valor em reais ou em US$, não os dois.");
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
        throw invalidField("quantity", "Informe a quantidade: este ativo tem cotação.");
      }
      if (row.micCode && body.originalAmount === undefined) {
        throw invalidField("originalAmount", "Informe o valor em US$: a posição é dos EUA.");
      }
      if (!row.micCode && body.originalAmount !== undefined) {
        throw invalidField("originalAmount", "Valor em US$ só para posição dos EUA.");
      }
      const amountCents = usdAmountCents ?? body.amountCents;
      if (amountCents === undefined) throw invalidField("amountCents", "Informe o valor.");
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
        throw invalidField(path, message);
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
    const values = await this.registration.resolve(userId, body, now);
    const [loaded, target] = await Promise.all([
      this.portfolio.load(userId, now),
      this.target(userId),
    ]);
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
    const quotes = draft.symbol
      ? await this.portfolio.getQuotes(userId, [draft], now)
      : loaded.quotes;
    const merged = new Map([...loaded.quotes.forValuation, ...quotes.forValuation]);
    const after = valueRows([...loaded.rows, draft], merged);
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
    } = toPosition(draft, valued, quotes, today);
    return {
      position,
      profile: target?.profile ?? null,
      before: beforeItems,
      after: afterItems,
      misaligned: warnings.length > 0,
      warnings,
    };
  }

  /** Resumo, posições por classe, alocação e duplicados, com uma leitura só da carteira. */
  async overview(userId: string, now = new Date()): Promise<PortfolioOverview> {
    const [loaded, target] = await Promise.all([
      this.portfolio.load(userId, now),
      this.target(userId),
    ]);
    const today = dayKeyInSaoPaulo(now);
    return {
      summary: await this.summarize(userId, loaded, today),
      positions: listPositions(loaded, { groupBy: "class", sortBy: "value", order: "desc" }, today),
      allocation: toAllocation(loaded, target),
      duplicates: listDuplicates(loaded, today),
    };
  }

  async summary(userId: string, now = new Date()): Promise<InvestmentSummaryResponse> {
    return this.summarize(userId, await this.portfolio.load(userId, now), dayKeyInSaoPaulo(now));
  }

  private async summarize(
    userId: string,
    { valuation }: LoadedPortfolio,
    today: string,
  ): Promise<InvestmentSummaryResponse> {
    const year = Number(today.slice(0, 4));
    const { movements, belongings, baseline } = await this.database.withUser(
      userId,
      async (tx) => ({
        movements: await this.repository.sumMovements(tx, userId, `${year}-01-01`, today),
        belongings: await this.belongings.of(tx, userId),
        baseline: await this.repository.findLastSnapshotBefore(tx, userId, {
          from: addMonthsToDayKey(today, -MONTH_CHANGE_BASELINE_MONTHS),
          before: `${today.slice(0, 7)}-01`,
        }),
      }),
    );
    return {
      investedCents: valuation.valueCents,
      costCents: valuation.costCents,
      gainCents: valuation.gainCents,
      returnPct: valuation.returnPct,
      monthChangeCents: baseline && valuation.valueCents - baseline.investedValueCents,
      unvaluedPositions: valuation.unvaluedPositions,
      year,
      contributionsYearCents: movements.contributionCents,
      redemptionsYearCents: movements.redemptionCents,
      dividendsYearCents: null,
      belongings,
      totalNetWorthCents: valuation.valueCents + belongings.netCents,
    };
  }

  async evolution(
    userId: string,
    query: EvolutionQuery,
    now = new Date(),
  ): Promise<EvolutionResponse> {
    const today = dayKeyInSaoPaulo(now);
    const months = EVOLUTION_MONTHS[query.period];
    const from = months === null ? null : addMonthsToDayKey(today, -months);
    const [snapshots, loaded] = await Promise.all([
      this.database.withUser(userId, (tx) => this.repository.listSnapshots(tx, userId, from)),
      this.portfolio.load(userId, now),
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
    const [loaded, target] = await Promise.all([
      this.portfolio.load(userId, now),
      this.target(userId),
    ]);
    return toAllocation(loaded, target);
  }

  async exposure(userId: string, now = new Date()): Promise<ExposureResponse> {
    const { valuation } = await this.portfolio.load(userId, now);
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
    return (await this.portfolio.load(userId, now)).valuation;
  }

  private target(userId: string): Promise<CurrentProfileTarget | null> {
    return this.database.withUser(userId, (tx) => this.profile.getCurrentTarget(tx, userId));
  }
}

function toPositions(loaded: LoadedPortfolio, today: string): Position[] {
  const valuedById = new Map(loaded.valuation.positions.map((p) => [p.id, p]));
  return loaded.rows.flatMap((row) => {
    const valued = valuedById.get(row.id);
    return valued ? [toPosition(row, valued, loaded.quotes, today)] : [];
  });
}

function listPositions(
  loaded: LoadedPortfolio,
  query: PositionListQuery,
  today: string,
): PositionListResponse {
  const positions = sortPositions(toPositions(loaded, today), query);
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

function listDuplicates(loaded: LoadedPortfolio, today: string): DuplicatePositionsResponse {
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
  const views = new Map(toPositions(loaded, today).map((v) => [v.id, v]));
  return {
    data: pairs.map((pair) => ({
      manual: views.get(pair.manualId)!,
      openFinance: views.get(pair.openFinanceId)!,
    })),
  };
}

function toAllocation(
  { valuation }: LoadedPortfolio,
  target: CurrentProfileTarget | null,
): AllocationResponse {
  return {
    profile: target?.profile ?? null,
    investedCents: valuation.valueCents,
    unvaluedPositions: valuation.unvaluedPositions,
    items: compareAllocation(classValues(valuation), target?.targetAllocation ?? null),
  };
}

/** Patrimônio investido por classe (fora: bens). */
function classValues(valuation: PortfolioValuation): Record<AssetClass, number> {
  return Object.fromEntries(
    ASSET_CLASSES.map((c) => [c, valuation.byClass.find((b) => b.assetClass === c)!.valueCents]),
  ) as Record<AssetClass, number>;
}
