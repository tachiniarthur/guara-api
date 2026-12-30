import { z } from "zod";
import { MAX_AMOUNT_CENTS } from "../portfolio";

/** Teto de um gasto do dia a dia (teto por categoria, assinatura, gasto futuro): R$ 100 milhões. */
export const MAX_SPENDING_CENTS = 100_000_000_00;

/** Centavos em respostas: qualquer inteiro, inclusive negativo. */
export const signedCentsSchema = z.number().int();
/** Centavos informados pela pessoa: de zero a R$ 100 bilhões (`MAX_AMOUNT_CENTS`). */
export const centsSchema = z.number().int().min(0).max(MAX_AMOUNT_CENTS);
export const positiveCentsSchema = centsSchema.min(1);

export const spendingCentsSchema = z.number().int().min(1).max(MAX_SPENDING_CENTS);

/** Porcentagem como string decimal com duas casas ("40.00"). */
export const percentSchema = z.string().regex(/^-?\d+\.\d{2}$/);

/** Mês "YYYY-MM", de 1900 a 2099 (o Postgres recusa o ano 0000). */
export const monthKeySchema = z
  .string()
  .regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/, "no formato YYYY-MM");

export const categoryIdSchema = z.string().regex(/^[a-z][a-z_]*$/, "id de categoria");
