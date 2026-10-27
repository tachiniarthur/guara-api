/** Tipos e formatos de relatório (E14, PROVISÓRIOS) e os nomes em pt-BR. TS puro, sem Nest. */

export const REPORT_TYPES = [
  "transactions",
  "monthly_spending",
  "portfolio",
  "full_export",
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_FORMATS = ["csv", "pdf", "json"] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

/** Formatos aceitos por tipo. */
export const REPORT_TYPE_FORMATS: Record<ReportType, readonly ReportFormat[]> = {
  transactions: ["csv"],
  monthly_spending: ["csv", "pdf"],
  portfolio: ["csv", "pdf"],
  full_export: ["json"],
};

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  transactions: "Extrato de lançamentos",
  monthly_spending: "Relatório mensal de gastos",
  portfolio: "Carteira de investimentos",
  full_export: "Cópia completa dos seus dados",
};

export const REPORT_CONTENT_TYPES: Record<ReportFormat, string> = {
  csv: "text/csv; charset=utf-8",
  pdf: "application/pdf",
  json: "application/json; charset=utf-8",
};

/** Dias que o arquivo fica disponível depois de pronto. PROVISÓRIO. */
export const REPORT_TTL_DAYS = 7;
