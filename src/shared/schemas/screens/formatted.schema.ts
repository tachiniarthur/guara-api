import { z } from "zod";

/**
 * Peças das respostas por tela (`/v1/screens/...`): o valor bruto junto do texto pronto. O front
 * mostra `formatted` e usa o bruto só para desenhar (barras, gráficos) ou preencher formulários.
 */
export const moneyValueSchema = z.object({
  cents: z.number().int().nullable(),
  formatted: z.string().describe('"R$ 1.234,56"; "—" sem valor'),
});
export type MoneyValue = z.output<typeof moneyValueSchema>;

export const percentValueSchema = z.object({
  value: z.number().nullable().describe("Pontos percentuais"),
  formatted: z.string().describe('"12,5%"; "—" sem valor'),
});
export type PercentValue = z.output<typeof percentValueSchema>;

/** O mês nos tamanhos que as telas usam. */
export const monthLabelsSchema = z.object({
  name: z.string().describe('"novembro"'),
  short: z.string().describe('"Nov 2026"'),
  long: z.string().describe('"Novembro 2026"'),
});
