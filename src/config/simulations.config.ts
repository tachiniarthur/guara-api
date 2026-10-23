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
