import { Injectable, Logger } from "@nestjs/common";
import { Database, ServiceDatabase } from "@/infra/database";
import { StorageClient } from "@/integrations";
import { AccountsService } from "@/modules/accounts/accounts.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import { InsightsService } from "@/modules/insights/insights.service";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { Notifier } from "@/modules/notifications/notifier.service";
import { TransactionsService } from "@/modules/transactions/transactions.service";
import { UsersService } from "@/modules/users/users.service";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import {
  REPORT_CONTENT_TYPES,
  REPORT_TTL_DAYS,
  type ReportFormat,
  type ReportType,
  type StatementRow,
  monthlySpendingCsv,
  monthlySpendingPdf,
  portfolioCsv,
  portfolioPdf,
  renderPdf,
  statementCsv,
} from "@/shared/reports";
import { FullExportBuilder } from "./full-export";
import { FAILED_MESSAGE, REPORTS_BUCKET, reportFileName, reportPath } from "./report-files";
import { type ReportExportRow, ReportsRepository } from "./reports.repository";

const DAY_MS = 24 * 60 * 60 * 1000;

export type GenerateOutcome = "ready" | "skipped" | "failed";

/**
 * Gera o arquivo de um pedido (job `generate-report`, no worker). Os dados vêm dos mesmos
 * services da API, lidos como o usuário (`Database.withUser`, com RLS); a cópia completa lê pela
 * conexão de serviço. O status muda pela conexão de serviço. Falha na última tentativa marca
 * `failed`; nas outras, o BullMQ tenta de novo.
 */
@Injectable()
export class ReportGenerator {
  private readonly logger = new Logger(ReportGenerator.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly database: Database,
    private readonly repository: ReportsRepository,
    private readonly storage: StorageClient,
    private readonly notifier: Notifier,
    private readonly transactions: TransactionsService,
    private readonly accounts: AccountsService,
    private readonly categories: CategoriesService,
    private readonly insights: InsightsService,
    private readonly investments: InvestmentsService,
    private readonly users: UsersService,
    private readonly fullExport: FullExportBuilder,
  ) {}

  async generate(
    userId: string,
    exportId: string,
    options: { finalAttempt: boolean },
    now = new Date(),
  ): Promise<GenerateOutcome> {
    const row = await this.serviceDb.db.transaction((tx) =>
      this.repository.start(tx, userId, exportId),
    );
    // Apagado pelo usuário ou já terminado: nada a fazer.
    if (!row) return "skipped";
    const format = row.format as ReportFormat;
    const path = reportPath(userId, row.id, format);
    try {
      const body = await this.build(row, now);
      await this.storage.upload(REPORTS_BUCKET, path, body, REPORT_CONTENT_TYPES[format]);
      const done = await this.serviceDb.db.transaction(async (tx) => {
        const ready = await this.repository.finish(tx, userId, row.id, {
          storagePath: path,
          fileName: reportFileName(
            row.type as ReportType,
            format,
            row.params,
            dayKeyInSaoPaulo(now),
          ),
          sizeBytes: body.length,
          readyAt: now,
          expiresAt: new Date(now.getTime() + REPORT_TTL_DAYS * DAY_MS),
        });
        if (ready) {
          await this.notifier.notify(tx, userId, {
            type: "report_ready",
            data: { exportId: row.id, type: row.type as ReportType, format },
            dedupeKey: `report-${row.id}`,
          });
        }
        return ready;
      });
      if (!done) {
        // Apagado enquanto gerava: o arquivo não pode ficar órfão no bucket.
        await this.storage.remove(REPORTS_BUCKET, [path]);
        return "skipped";
      }
      this.logger.log(
        { exportId: row.id, type: row.type, format, sizeBytes: body.length },
        "relatório gerado",
      );
      return "ready";
    } catch (error) {
      if (!options.finalAttempt) throw error;
      this.logger.error(
        { exportId: row.id, type: row.type, err: error },
        "falha ao gerar relatório",
      );
      await this.serviceDb.db.transaction((tx) =>
        this.repository.fail(tx, userId, row.id, FAILED_MESSAGE),
      );
      await this.removeOrphan(row.id, path);
      return "failed";
    }
  }

  /** O arquivo pode já estar no bucket, e a limpeza diária só olha os pedidos prontos. */
  private async removeOrphan(exportId: string, path: string): Promise<void> {
    try {
      await this.storage.remove(REPORTS_BUCKET, [path]);
    } catch (error) {
      this.logger.error({ exportId, err: error }, "arquivo de relatório falho não foi apagado");
    }
  }

  private async build(row: ReportExportRow, now: Date): Promise<Buffer> {
    const userId = row.userId;
    const params = row.params as { from?: string; to?: string; month?: string };
    switch (row.type as ReportType) {
      case "transactions":
        return statementCsv(await this.statementRows(userId, params.from!, params.to!));
      case "monthly_spending": {
        const summary = await this.insights.spending(userId, params.month, now);
        return row.format === "pdf"
          ? renderPdf(monthlySpendingPdf(summary, now), now)
          : monthlySpendingCsv(summary);
      }
      case "portfolio": {
        const query = { groupBy: "none", sortBy: "value", order: "desc" } as const;
        const [summary, positions, allocation] = await Promise.all([
          this.investments.summary(userId, now),
          this.investments.list(userId, query, now),
          this.investments.allocation(userId, now),
        ]);
        return row.format === "pdf"
          ? renderPdf(portfolioPdf(summary, positions.data, allocation, now), now)
          : portfolioCsv(positions.data);
      }
      case "full_export": {
        const cpf = await this.users.cpfOf(userId);
        const data = await this.serviceDb.db.transaction((tx) =>
          this.fullExport.build(tx, { userId, cpf, now }),
        );
        return Buffer.from(JSON.stringify(data, null, 2), "utf8");
      }
    }
  }

  private async statementRows(userId: string, from: string, to: string): Promise<StatementRow[]> {
    const tree = (await this.categories.list(userId)).data;
    const names = new Map<string, string>();
    for (const category of tree) {
      names.set(category.id, category.name);
      for (const sub of category.subcategories) names.set(sub.id, sub.name);
    }
    return this.database.withUser(userId, async (tx) => {
      const balances = await this.accounts.balances(tx, userId);
      const accountNames = new Map(
        (balances?.accounts ?? []).map((account) => [
          account.id,
          `${account.institutionName} · ${account.name}`,
        ]),
      );
      const items = await this.transactions.listAll(tx, userId, { from, to });
      return items.map((item) => ({
        occurredOn: item.occurredOn,
        description: item.description,
        merchantName: item.merchantName,
        categoryName: item.categoryId ? (names.get(item.categoryId) ?? null) : null,
        accountName: accountNames.get(item.accountId) ?? null,
        kind: item.kind,
        direction: item.direction,
        amountCents: item.amountCents,
      }));
    });
  }
}
