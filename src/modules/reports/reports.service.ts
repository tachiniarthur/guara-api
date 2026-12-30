import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import type { Queue } from "bullmq";
import { AppException } from "@/common/errors";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { Database } from "@/infra/database";
import { type GenerateReportJobData, QueueName, ReportsJob } from "@/infra/queue";
import { StorageClient } from "@/integrations";
import { addDaysToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { REPORT_CONTENT_TYPES, type ReportFormat, type ReportType } from "@/shared/reports";
import type {
  CreateReportExportRequest,
  ReportExport,
  ReportExportListResponse,
} from "@/shared/schemas";
import { FAILED_MESSAGE, REPORTS_BUCKET, reportPath } from "./report-files";
import { type ReportExportRow, ReportsRepository } from "./reports.repository";

/** Pedidos na fila ou gerando ao mesmo tempo, por usuário. PROVISÓRIO. */
export const MAX_REPORTS_IN_PROGRESS = 2;
/** Pedido em andamento há mais que isto conta como falho (o worker caiu no meio). */
const STUCK_AFTER_MS = 60 * 60 * 1000;
/** Período máximo do extrato. PROVISÓRIO. */
export const MAX_STATEMENT_DAYS = 366;
const LIST_LIMIT = 50;

const iso = (date: Date | null) => date?.toISOString() ?? null;

/** Situação na leitura: o job de limpeza e o worker podem ainda não ter gravado a mudança. */
function currentStatus(row: ReportExportRow, now: Date): ReportExport["status"] {
  if (row.status === "ready" && row.expiresAt !== null && row.expiresAt <= now) return "expired";
  const isInProgress = row.status === "queued" || row.status === "processing";
  if (isInProgress && now.getTime() - row.createdAt.getTime() > STUCK_AFTER_MS) return "failed";
  return row.status as ReportExport["status"];
}

function toExport(row: ReportExportRow, now: Date): ReportExport {
  const status = currentStatus(row, now);
  return {
    id: row.id,
    type: row.type as ReportType,
    format: row.format as ReportFormat,
    params: row.params,
    status,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    error: status === "failed" ? (row.error ?? FAILED_MESSAGE) : null,
    createdAt: row.createdAt.toISOString(),
    readyAt: iso(row.readyAt),
    expiresAt: iso(row.expiresAt),
  };
}

export interface ReportDownload {
  body: Buffer;
  contentType: string;
  fileName: string;
}

/**
 * Relatórios e exportação (E14). A API registra o pedido e enfileira `generate-report`; o worker
 * gera o arquivo no bucket privado e avisa pelo `notify()`. O download passa por aqui, checando
 * o dono. Exporta o contrato C3 (`purgeUser`) para a exclusão de conta.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly database: Database,
    private readonly repository: ReportsRepository,
    private readonly storage: StorageClient,
    @InjectQueue(QueueName.REPORTS) private readonly queue: Queue<GenerateReportJobData>,
    private readonly plans: PlanLimitsService,
  ) {}

  async create(
    userId: string,
    body: CreateReportExportRequest,
    now = new Date(),
  ): Promise<ReportExport> {
    const params = this.paramsOf(body, dayKeyInSaoPaulo(now));
    await this.assertPlan(userId, body, now);
    const row = await this.database.withUser(userId, async (tx) => {
      await this.repository.lockUser(tx, userId);
      const since = new Date(now.getTime() - STUCK_AFTER_MS);
      if ((await this.repository.countInProgress(tx, userId, since)) >= MAX_REPORTS_IN_PROGRESS) {
        throw AppException.conflict(
          `Você já tem ${MAX_REPORTS_IN_PROGRESS} relatórios sendo gerados. Espere um ficar ` +
            "pronto para pedir outro.",
        );
      }
      return this.repository.insert(tx, userId, { type: body.type, format: body.format, params });
    });
    try {
      await this.queue.add(
        ReportsJob.GENERATE,
        { userId, exportId: row.id },
        { jobId: `report-${row.id}`, attempts: 3 },
      );
    } catch (error) {
      // Sem o job o pedido ficaria na fila para sempre: desfaz e devolve o erro.
      await this.database.withUser(userId, (tx) => this.repository.remove(tx, userId, row.id));
      throw error;
    }
    return toExport(row, now);
  }

  async list(userId: string, now = new Date()): Promise<ReportExportListResponse> {
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.list(tx, userId, LIST_LIMIT),
    );
    return { data: rows.map((row) => toExport(row, now)) };
  }

  async get(userId: string, id: string, now = new Date()): Promise<ReportExport> {
    return toExport(await this.require(userId, id), now);
  }

  async download(userId: string, id: string, now = new Date()): Promise<ReportDownload> {
    const row = await this.require(userId, id);
    const view = toExport(row, now);
    if (view.status === "expired") {
      throw AppException.conflict("Esse arquivo venceu e foi apagado. Peça o relatório de novo.");
    }
    if (view.status === "failed") throw AppException.conflict(FAILED_MESSAGE);
    if (view.status !== "ready" || !row.storagePath) {
      throw AppException.conflict("O relatório ainda não está pronto.");
    }
    const body = await this.storage.download(REPORTS_BUCKET, row.storagePath);
    if (!body) {
      throw AppException.conflict("Esse arquivo venceu e foi apagado. Peça o relatório de novo.");
    }
    return {
      body,
      contentType: REPORT_CONTENT_TYPES[row.format as ReportFormat],
      fileName: row.fileName ?? `guara-relatorio.${row.format}`,
    };
  }

  /** Apaga o pedido e o arquivo (o arquivo primeiro: se o Storage falhar, nada some). */
  async remove(userId: string, id: string): Promise<void> {
    const row = await this.require(userId, id);
    await this.storage.remove(REPORTS_BUCKET, [
      row.storagePath ?? reportPath(userId, row.id, row.format as ReportFormat),
    ]);
    await this.database.withUser(userId, (tx) => this.repository.remove(tx, userId, id));
  }

  /**
   * Contrato C3: apaga todos os arquivos de exportação do usuário (no bucket privado de
   * relatórios). Idempotente: chamar de novo, ou para quem nunca exportou, não falha. As linhas
   * de `report_exports` somem em cascata com o usuário; os arquivos, não, por isso esta chamada.
   */
  async purgeUser(userId: string): Promise<void> {
    const paths = await this.storage.list(REPORTS_BUCKET, userId);
    if (paths.length > 0) await this.storage.remove(REPORTS_BUCKET, paths);
    this.logger.log({ userId, files: paths.length }, "arquivos de relatório do usuário apagados");
  }

  /**
   * Exportar é do Plus para cima, dentro do histórico do plano. A cópia completa dos dados
   * (LGPD) vale para qualquer plano.
   */
  private async assertPlan(
    userId: string,
    body: CreateReportExportRequest,
    now: Date,
  ): Promise<void> {
    if (body.type === "full_export") return;
    await this.plans.assert(userId, PlanFeature.EXPORTS);
    const month = body.type === "transactions" ? body.from! : body.month;
    if (month) await this.plans.assertMonth(userId, month.slice(0, 7), now);
  }

  /** Valida o período ou o mês e devolve o que fica gravado em `params`. */
  private paramsOf(body: CreateReportExportRequest, today: string): Record<string, unknown> {
    switch (body.type) {
      case "transactions": {
        // O schema garante `from` e `to` neste tipo.
        const from = body.from!;
        const to = body.to!;
        if (from > to)
          throw AppException.invalidField("from", "O início vem depois do fim do período.");
        if (to > today) throw AppException.invalidField("to", "O período não pode passar de hoje.");
        if (addDaysToDayKey(from, MAX_STATEMENT_DAYS - 1) < to) {
          throw AppException.invalidField(
            "to",
            `O extrato vai até ${MAX_STATEMENT_DAYS} dias de período.`,
          );
        }
        return { from, to };
      }
      case "monthly_spending": {
        const month = body.month!;
        if (month > today.slice(0, 7))
          throw AppException.invalidField("month", "Esse mês ainda não começou.");
        return { month };
      }
      case "portfolio":
      case "full_export":
        return {};
    }
  }

  private async require(userId: string, id: string): Promise<ReportExportRow> {
    const row = await this.database.withUser(userId, (tx) => this.repository.find(tx, userId, id));
    if (!row) throw AppException.notFound("Não encontramos esse relatório.");
    return row;
  }
}
