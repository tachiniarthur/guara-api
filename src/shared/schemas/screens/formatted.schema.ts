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

export const changeDirectionSchema = z
  .enum(["up", "down"])
  .nullable()
  .describe("Zero conta como up; null sem valor");

/** Variação em pontos percentuais: o texto não leva sinal, quem mostra o lado é `direction`. */
export const percentChangeSchema = percentValueSchema.extend({ direction: changeDirectionSchema });
export type PercentChange = z.output<typeof percentChangeSchema>;

/** Uma linha "rótulo: valor". */
export const labeledValueSchema = z.object({ label: z.string(), value: z.string() });
export type LabeledValue = z.output<typeof labeledValueSchema>;

/** O mês nos tamanhos que as telas usam. */
export const monthLabelsSchema = z.object({
  name: z.string().describe('"novembro"'),
  short: z.string().describe('"Nov 2026"'),
  long: z.string().describe('"Novembro 2026"'),
});

/** Trecho de uma frase; os enfatizados aparecem em destaque. */
export const textPartSchema = z.object({ text: z.string(), isEmphasized: z.boolean() });
export type TextPart = z.output<typeof textPartSchema>;

/** Mês pedido por uma tela (`?month=2026-10`); sem ele, o atual. */
export const screenMonthQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "no formato YYYY-MM")
    .optional()
    .describe("Padrão: o mês atual (São Paulo)"),
});
export type ScreenMonthQuery = z.output<typeof screenMonthQuerySchema>;
