import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { BelongingsTotals } from "@/modules/belongings/belongings-totals.service";
import { PricesService } from "@/modules/market/prices";
import { type QuoteSnapshot, QuotesService } from "@/modules/market/quotes.service";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { type AssetClass, type QuoteForValuation, valuePortfolio } from "@/shared/portfolio";
import type { AssetType } from "@/shared/schemas";
import { InvestmentsRepository } from "./investments.repository";

const USERS_PAGE = 200;

export interface SnapshotRunResult {
  snapshotDate: string;
  users: number;
  written: number;
  failed: number;
}

/**
 * Job `snapshot-portfolio`, no worker (conexão de serviço, sem RLS: todo SQL filtra por
 * `user_id`). Grava o patrimônio do dia de cada usuário com posição; a falha de um usuário fica
 * no log e não impede os outros. Rodar de novo no mesmo dia não sobrescreve a foto.
 */
@Injectable()
export class PortfolioSnapshotService {
  private readonly logger = new Logger(PortfolioSnapshotService.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: InvestmentsRepository,
    private readonly belongings: BelongingsTotals,
    private readonly quotes: QuotesService,
    private readonly prices: PricesService,
  ) {}

  async snapshotAll(now = new Date()): Promise<SnapshotRunResult> {
    const snapshotDate = dayKeyInSaoPaulo(now);
    const result: SnapshotRunResult = { snapshotDate, users: 0, written: 0, failed: 0 };
    let after: string | null = null;
    for (;;) {
      const cursor: string | null = after;
      const userIds: string[] = await this.serviceDb.db.transaction((tx) =>
        this.repository.listUsersWithPositions(tx, cursor, USERS_PAGE),
      );
      for (const userId of userIds) {
        result.users += 1;
        try {
          if (await this.snapshotUser(userId, snapshotDate, now)) result.written += 1;
        } catch (error) {
          result.failed += 1;
          this.logger.error({ userId, err: error }, "falha na foto diária da carteira");
        }
      }
      if (userIds.length < USERS_PAGE) break;
      after = userIds[userIds.length - 1]!;
    }
    return result;
  }

  /** Foto de um usuário. `false` se a do dia já existia. */
  async snapshotUser(userId: string, snapshotDate: string, now = new Date()): Promise<boolean> {
    const db = this.serviceDb.db;
    const [rows, belongings] = await db.transaction(
      async (tx) =>
        [
          await this.repository.listPositions(tx, userId),
          await this.belongings.of(tx, userId),
        ] as const,
    );
    const targets = rows.flatMap((row) =>
      row.symbol && !row.micCode
        ? [{ symbol: row.symbol, assetType: row.instrumentType as AssetType }]
        : [],
    );
    // Ativos dos EUA: em reais pelo câmbio do momento. A licença vale por usuário (com `dev`, só
    // os da allowlist têm cotação; os demais ficam sem valor na foto, como na tela).
    const abroad = rows.flatMap((row) =>
      row.symbol && row.micCode ? [{ symbol: row.symbol, micCode: row.micCode }] : [],
    );
    const snapshots =
      targets.length > 0
        ? await this.quotes.getQuotes(targets, now)
        : new Map<string, QuoteSnapshot | null>();
    const quotes = new Map<string, QuoteForValuation | null>();
    for (const [symbol, snapshot] of snapshots) {
      quotes.set(symbol, {
        priceCents: snapshot?.priceCents ?? null,
        quotedOn: snapshot?.quotedAt ? dayKeyInSaoPaulo(snapshot.quotedAt) : null,
      });
    }
    if (abroad.length > 0) {
      for (const [key, found] of await this.prices.quotesInBrl(userId, abroad, now)) {
        quotes.set(key, {
          priceCents: found?.priceBrlCents ?? null,
          quotedOn: found?.quote.asOf ? dayKeyInSaoPaulo(found.quote.asOf) : null,
        });
      }
    }
    const valuation = valuePortfolio(
      rows.map((row) => ({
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
      })),
      quotes,
    );
    return db.transaction((tx) =>
      this.repository.insertSnapshot(tx, {
        userId,
        snapshotDate,
        investedValueCents: valuation.valueCents,
        costCents: valuation.costCents,
        unvaluedPositions: valuation.unvaluedPositions,
        belongingsNetCents: belongings.netCents,
        totalCents: valuation.valueCents + belongings.netCents,
      }),
    );
  }
}
