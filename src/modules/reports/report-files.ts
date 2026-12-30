import type { ReportFormat, ReportType } from "@/shared/reports";

/** Bucket privado dos arquivos de relatório (só a API acessa, com a service role). */
export const REPORTS_BUCKET = "report-exports";

/** Caminho do arquivo no bucket: uma pasta por usuário (o C3 apaga a pasta inteira). */
export const reportPath = (userId: string, exportId: string, format: ReportFormat) =>
  `${userId}/${exportId}.${format}`;

/** O pedido dono de um arquivo (o inverso de `reportPath`). */
export const exportIdOfPath = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]*$/, "");

const SLUGS: Record<ReportType, string> = {
  transactions: "extrato",
  monthly_spending: "gastos",
  portfolio: "carteira",
  full_export: "dados",
};

/** Nome do arquivo no download, só ASCII: "guara-gastos-2026-10.pdf". */
export function reportFileName(
  type: ReportType,
  format: ReportFormat,
  params: Record<string, unknown>,
  today: string,
): string {
  const detail =
    type === "transactions"
      ? `${String(params.from)}-a-${String(params.to)}`
      : type === "monthly_spending"
        ? String(params.month)
        : today;
  return `guara-${SLUGS[type]}-${detail}.${format}`;
}

/** Mensagem do pedido que não deu certo. */
export const FAILED_MESSAGE = "Não conseguimos gerar o relatório. Tente pedir de novo.";
