import { z } from "zod";
import { REPORT_FORMATS, REPORT_TYPES, REPORT_TYPE_FORMATS } from "../reports/labels";

const day = z.iso.date();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "no formato YYYY-MM");

export const reportTypeSchema = z
  .enum(REPORT_TYPES)
  .describe(
    "transactions: extrato (CSV); monthly_spending: gastos do mês (CSV ou PDF); portfolio: carteira (CSV ou PDF); full_export: cópia completa dos dados (JSON)",
  );
export const reportFormatSchema = z.enum(REPORT_FORMATS);
export const reportStatusSchema = z
  .enum(["queued", "processing", "ready", "failed", "expired"])
  .describe("expired: o arquivo venceu (7 dias) e foi apagado; peça de novo");

/** Campos de cada tipo: extrato pede período; gastos do mês pedem o mês; os outros, nada. */
const PARAMS_BY_TYPE = {
  transactions: ["from", "to"],
  monthly_spending: ["month"],
  portfolio: [],
  full_export: [],
} as const satisfies Record<(typeof REPORT_TYPES)[number], readonly string[]>;
const PARAM_KEYS = ["from", "to", "month"] as const;

/**
 * Body de `POST /v1/reports/exports`. O tipo decide o formato (transactions: csv;
 * monthly_spending e portfolio: csv ou pdf; full_export: json) e os campos (transactions:
 * `from` e `to`; monthly_spending: `month`).
 */
export const createReportExportRequestSchema = z
  .strictObject({
    type: reportTypeSchema,
    format: reportFormatSchema,
    from: day.optional().describe("transactions: primeiro dia (São Paulo)"),
    to: day.optional().describe("transactions: último dia, até hoje; até 366 dias de período"),
    month: month.optional().describe("monthly_spending: mês do relatório, até o atual"),
  })
  .superRefine((body, ctx) => {
    if (!REPORT_TYPE_FORMATS[body.type].includes(body.format)) {
      ctx.addIssue({
        code: "custom",
        path: ["format"],
        message: `Para esse relatório, use ${REPORT_TYPE_FORMATS[body.type].join(" ou ")}.`,
      });
    }
    const expected: readonly string[] = PARAMS_BY_TYPE[body.type];
    for (const key of PARAM_KEYS) {
      if (expected.includes(key) && body[key] === undefined) {
        ctx.addIssue({ code: "custom", path: [key], message: "Obrigatório para esse relatório." });
      }
      if (!expected.includes(key) && body[key] !== undefined) {
        ctx.addIssue({ code: "custom", path: [key], message: "Não se aplica a esse relatório." });
      }
    }
  });
export type CreateReportExportRequest = z.output<typeof createReportExportRequestSchema>;

export const reportExportSchema = z.object({
  id: z.uuid(),
  type: reportTypeSchema,
  format: reportFormatSchema,
  params: z.record(z.string(), z.unknown()).describe("Período ou mês pedido"),
  status: reportStatusSchema,
  fileName: z.string().nullable(),
  sizeBytes: z.number().int().nullable(),
  error: z.string().nullable().describe("Motivo em pt-BR quando failed"),
  createdAt: z.iso.datetime(),
  readyAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime().nullable().describe("Até quando o arquivo pode ser baixado"),
});
export type ReportExport = z.output<typeof reportExportSchema>;

export const reportExportListResponseSchema = z.object({ data: z.array(reportExportSchema) });
export type ReportExportListResponse = z.output<typeof reportExportListResponseSchema>;

export const reportExportIdParamSchema = z.object({ id: z.uuid() });
