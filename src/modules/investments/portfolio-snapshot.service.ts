import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { BelongingsTotals } from "@/modules/belongings/belongings-totals.service";
import { PricesService, type QuoteInBrl } from "@/modules/market/prices";
import { QuotesService } from "@/modules/market/quotes.service";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type { AssetType } from "@/shared/schemas";
import { InvestmentsRepository, type PositionRow } from "./investments.repository";
import {
  type PortfolioQuotes,
  domesticRows,
  foreignListings,
  toPortfolioQuotes,
  valueRows,
} from "./portfolio-valuation";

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
    const quotes = await this.getQuotes(userId, rows, now);
    const valuation = valueRows(rows, quotes.forValuation);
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

  /**
   * Cotações da carteira pelas mesmas regras da tela. A diferença: com a fonte fora do ar e sem
   * nenhuma cotação anterior, a foto falha (e o job tenta de novo) em vez de gravar um patrimônio
   * menor que o real, que apareceria como queda na evolução. Ativos dos EUA dependem da licença de
   * cada usuário: sem ela ficam sem valor na foto, como na tela.
   */
  private async getQuotes(
    userId: string,
    rows: PositionRow[],
    now: Date,
  ): Promise<PortfolioQuotes> {
    const targets = domesticRows(rows).map((row) => ({
      symbol: row.symbol,
      assetType: row.instrumentType as AssetType,
    }));
    const abroad = foreignListings(rows);
    const domestic = await this.quotes.getQuotesOrFail(targets, now);
    const foreign =
      abroad.length > 0
        ? await this.prices.quotesInBrl(userId, abroad, now)
        : new Map<string, QuoteInBrl | null>();
    return toPortfolioQuotes(
      [...domestic].map(([symbol, snapshot]) => ({
        symbol,
        priceCents: snapshot?.priceCents ?? null,
        quotedAt: snapshot?.quotedAt ?? null,
      })),
      foreign,
    );
  }
}
