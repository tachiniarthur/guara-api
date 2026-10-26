import { sql } from "drizzle-orm";
import { bigint, check, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { ownerPolicies, timestamps, userIdColumn } from "./_shared";

/**
 * Pedidos de relatório e exportação (E14). A API cria o pedido (`queued`) e o worker gera o
 * arquivo no bucket privado `report-exports` do Storage (`storage_path`), que vence em 7 dias
 * (`expires_at`); o job de limpeza apaga o arquivo e marca `expired`. O download passa pela API.
 */
export const reportExports = pgTable(
  "report_exports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    type: text("type").notNull(),
    format: text("format").notNull(),
    /** Período ou mês pedido, conforme o tipo. */
    params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("queued"),
    storagePath: text("storage_path"),
    fileName: text("file_name"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    /** Motivo em pt-BR quando `failed`. */
    error: text("error"),
    readyAt: timestamp("ready_at", { withTimezone: true, mode: "date" }),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }),
    ...timestamps,
  },
  (t) => [
    index("report_exports_user_id_created_at_idx").on(t.userId, t.createdAt.desc()),
    index("report_exports_expires_at_idx")
      .on(t.expiresAt)
      .where(sql`${t.status} = 'ready'`),
    check(
      "report_exports_type_check",
      sql`${t.type} in ('transactions', 'monthly_spending', 'portfolio', 'full_export')`,
    ),
    check("report_exports_format_check", sql`${t.format} in ('csv', 'pdf', 'json')`),
    check(
      "report_exports_type_format_check",
      sql`(${t.type} = 'transactions' and ${t.format} = 'csv')
        or (${t.type} in ('monthly_spending', 'portfolio') and ${t.format} in ('csv', 'pdf'))
        or (${t.type} = 'full_export' and ${t.format} = 'json')`,
    ),
    check(
      "report_exports_status_check",
      sql`${t.status} in ('queued', 'processing', 'ready', 'failed', 'expired')`,
    ),
    check(
      "report_exports_ready_check",
      sql`(${t.status} = 'ready') = (${t.storagePath} is not null)
        and (${t.status} <> 'ready' or (${t.sizeBytes} is not null and ${t.expiresAt} is not null and ${t.readyAt} is not null))`,
    ),
    ...ownerPolicies("report_exports", t.userId),
  ],
).enableRLS();

export type ReportExportRow = typeof reportExports.$inferSelect;
