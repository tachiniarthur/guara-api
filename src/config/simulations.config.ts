import type { InvestorProfileKind } from "@/shared/investor-profile";
import type { ReturnByHorizonConfig } from "@/shared/simulations";

/**
 * Rentabilidade padrão do simulador e das metas, por prazo. PROVISÓRIO: valores para o dono do
 * produto decidir (veja "Provisório" em `docs/progress/fases/6-simulador-e-metas.md`).
 *
 * - Até `shortHorizonMaxMonths` (inclusive), o padrão é o CDI atual.
 * - Acima disso, `longTermRealReturnPct` (% ao ano acima da inflação) composta com a inflação
 *   em uso: o CDI de hoje não deve durar décadas.
 *
 * O usuário sempre pode informar a rentabilidade e a inflação na simulação.
 */
export const RETURN_BY_HORIZON: ReturnByHorizonConfig = {
  // PROVISÓRIO: 5 anos.
  shortHorizonMaxMonths: 60,
  // PROVISÓRIO: 4% ao ano acima da inflação.
  longTermRealReturnPct: "4",
};

/**
 * Rentabilidade real (% ao ano acima da inflação) sugerida na tela do Simulador para cada perfil
 * de investidor. PROVISÓRIO: valores do design, para o dono do produto decidir.
 */
export const REAL_RETURN_BY_PROFILE = {
  conservative: 3,
  moderate: 4,
  aggressive: 5,
} as const satisfies Record<InvestorProfileKind, number>;

/**
 * Onde guardar o dinheiro de um objetivo, com o rendimento líquido por mês (% já sem o imposto).
 * PROVISÓRIO: valores fixos do design; não acompanham o CDI.
 */
export const SAVINGS_PLACES = [
  { id: "cdb", label: "CDB 110% CDI", monthlyReturnPct: 0.9 },
  { id: "treasury", label: "Tesouro Selic", monthlyReturnPct: 0.82 },
  { id: "bank_pot", label: "Caixinha do banco", monthlyReturnPct: 0.82 },
] as const;

/** Premissas que a tela do Simulador mostra antes de a pessoa mexer. PROVISÓRIO: do design. */
export const RETIREMENT_DEFAULTS = {
  years: 25,
  monthlyIncomeCents: 1_000_000,
  withdrawalPct: 4,
} as const;

/** O objetivo de quem ainda não tem meta em aberto. */
export const GOAL_DEFAULTS = {
  name: "Meu objetivo",
  costCents: 1_000_000,
  months: 12,
  savedCents: 0,
} as const;

export const SPENDING_CUT_DEFAULTS = { percent: 80, realReturnPct: 4 } as const;
