import { Injectable } from "@nestjs/common";
import { and, asc, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";
import type { ReportFormat, ReportType } from "@/shared/reports";

const { reportExports } = schema;

export type ReportExportRow = typeof reportExports.$inferSelect;

/** SQL dos pedidos de relatório. Todo método filtra por `userId`, além do RLS. */
@Injectable()
export class ReportsRepository {
  list(db: DbExecutor, userId: string, limit: number): Promise<ReportExportRow[]> {
    return db
      .select()
      .from(reportExports)
      .where(eq(reportExports.userId, userId))
      .orderBy(desc(reportExports.createdAt), desc(reportExports.id))
      .limit(limit);
  }

  async find(db: DbExecutor, userId: string, id: string): Promise<ReportExportRow | null> {
    const [row] = await db
      .select()
      .from(reportExports)
      .where(and(eq(reportExports.userId, userId), eq(reportExports.id, id)));
    return row ?? null;
  }

  /** Serializa os pedidos do mesmo usuário até o fim da transação (limite de em andamento). */
  async lockUser(db: DbExecutor, userId: string): Promise<void> {
    await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`reports:${userId}`}))`);
  }

  /** Pedidos na fila ou gerando, criados depois de `since` (os mais velhos não travam o limite). */
  async countInProgress(db: DbExecutor, userId: string, since: Date): Promise<number> {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reportExports)
      .where(
        and(
          eq(reportExports.userId, userId),
          inArray(reportExports.status, ["queued", "processing"]),
          gt(reportExports.createdAt, since),
        ),
      );
    return row?.count ?? 0;
  }

  async insert(
    db: DbExecutor,
    userId: string,
    values: { type: ReportType; format: ReportFormat; params: Record<string, unknown> },
  ): Promise<ReportExportRow> {
    const [row] = await db
      .insert(reportExports)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  async remove(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(reportExports)
      .where(and(eq(reportExports.userId, userId), eq(reportExports.id, id)))
      .returning({ id: reportExports.id });
    return rows.length > 0;
  }

  // --- worker (conexão de serviço) ---

  /** Assume o pedido para gerar; `null` se ele foi apagado ou já terminou. */
  async start(db: DbExecutor, userId: string, id: string): Promise<ReportExportRow | null> {
    const [row] = await db
      .update(reportExports)
      .set({ status: "processing" })
      .where(
        and(
          eq(reportExports.userId, userId),
          eq(reportExports.id, id),
          inArray(reportExports.status, ["queued", "processing"]),
        ),
      )
      .returning();
    return row ?? null;
  }

  /** Marca pronto; `null` se o pedido sumiu (apagado enquanto gerava). */
  async finish(
    db: DbExecutor,
    userId: string,
    id: string,
    file: {
      storagePath: string;
      fileName: string;
      sizeBytes: number;
      readyAt: Date;
      expiresAt: Date;
    },
  ): Promise<ReportExportRow | null> {
    const [row] = await db
      .update(reportExports)
      .set({ status: "ready", error: null, ...file })
      .where(
        and(
          eq(reportExports.userId, userId),
          eq(reportExports.id, id),
          eq(reportExports.status, "processing"),
        ),
      )
      .returning();
    return row ?? null;
  }

  async fail(db: DbExecutor, userId: string, id: string, error: string): Promise<void> {
    await db
      .update(reportExports)
      .set({ status: "failed", error })
      .where(
        and(
          eq(reportExports.userId, userId),
          eq(reportExports.id, id),
          inArray(reportExports.status, ["queued", "processing"]),
        ),
      );
  }

  /** Prontos que venceram (de qualquer usuário), os mais antigos primeiro. */
  listExpired(db: DbExecutor, now: Date, limit: number) {
    return db
      .select({
        id: reportExports.id,
        userId: reportExports.userId,
        storagePath: reportExports.storagePath,
      })
      .from(reportExports)
      .where(and(eq(reportExports.status, "ready"), lte(reportExports.expiresAt, now)))
      .orderBy(asc(reportExports.expiresAt))
      .limit(limit);
  }

  async markExpired(db: DbExecutor, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await db
      .update(reportExports)
      .set({ status: "expired", storagePath: null })
      .where(and(inArray(reportExports.id, ids), eq(reportExports.status, "ready")));
  }
}
