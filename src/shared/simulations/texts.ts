/**
 * Textos do simulador, num lugar só. Neutros: descrevem a estimativa a partir das premissas,
 * nunca prometem retorno nem citam produto ou ativo. TS puro, sem Nest.
 */
import { formatBRL } from "../money";
import type { GoalResult, RetirementInput, RetirementResult, SpendingCutResult } from "./modes";
import type { Assumptions } from "./projection";

export const SIMULATION_DISCLAIMER =
  "Estimativa a partir das premissas informadas, não promessa de retorno. Rentabilidade e " +
  "inflação mudam com o tempo e o resultado real pode ser bem diferente. A conta não considera " +
  "imposto de renda nem taxas e não é recomendação de nenhum investimento.";

export const SPENDING_CUT_SOURCE_NOTE =
  "Por enquanto, informe o valor do gasto. Quando a conexão com os bancos estiver disponível, " +
  "ele poderá vir dos seus próprios gastos.";

const pct = (value: string) => `${value.replace(".", ",")}%`;

/** "2 anos e 3 meses", "1 ano", "5 meses", "hoje". */
export function formatMonths(months: number): string {
  if (months === 0) return "hoje";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts: string[] = [];
  if (years > 0) parts.push(`${years} ${years === 1 ? "ano" : "anos"}`);
  if (rest > 0) parts.push(`${rest} ${rest === 1 ? "mês" : "meses"}`);
  return parts.join(" e ");
}

export function assumptionsSummary(assumptions: Assumptions, realReturnPct: string): string {
  return (
    `Rentabilidade de ${pct(assumptions.annualReturnPct)} ao ano e inflação de ` +
    `${pct(assumptions.annualInflationPct)} ao ano (${pct(realReturnPct)} ao ano acima da ` +
    `inflação). Os valores de hoje descontam essa inflação; os nominais são os que apareceriam ` +
    `no extrato.`
  );
}

export function retirementSummary(input: RetirementInput, result: RetirementResult): string {
  const { accumulation, income } = result;
  const parts = [
    `Nessas premissas, aos ${input.retirementAge} anos o patrimônio estimado seria de cerca de ` +
      `${formatBRL(accumulation.finalNominalCents)} (${formatBRL(accumulation.finalTodayCents)} ` +
      `em valores de hoje).`,
    `Ele pagaria uma renda de cerca de ${formatBRL(income.sustainableMonthlyTodayCents)} por mês ` +
      `em valores de hoje até os ${input.incomeUntilAge} anos.`,
  ];
  if (result.desired) {
    const { desired } = result;
    parts.push(
      desired.reached
        ? `A renda desejada de ${formatBRL(desired.monthlyTodayCents)} por mês caberia nessa estimativa.`
        : desired.requiredContribution
          ? `Para a renda desejada de ${formatBRL(desired.monthlyTodayCents)} por mês, o aporte ` +
            `estimado seria de ${formatBRL(desired.requiredContribution.monthlyTodayCents)} por ` +
            `mês em valores de hoje.`
          : `A renda desejada de ${formatBRL(desired.monthlyTodayCents)} por mês não caberia ` +
            `nessa estimativa.`,
    );
  }
  return parts.join(" ");
}

export function goalSummary(result: GoalResult): string {
  if (!result.required) {
    return (
      `Com prazo zero, não há tempo para aportes: o que você tem hoje não chega a ` +
      `${formatBRL(result.targetTodayCents)}.`
    );
  }
  const target =
    result.months === 0
      ? formatBRL(result.targetTodayCents)
      : `${formatBRL(result.targetTodayCents)} em valores de hoje ` +
        `(${formatBRL(result.targetNominalCents)} daqui a ${formatMonths(result.months)})`;
  if (result.alreadyReached) {
    return `Nessas premissas, o valor que você já tem chegaria a ${target} sem novos aportes.`;
  }
  return (
    `Nessas premissas, para juntar ${target}, o aporte estimado seria de ` +
    `${formatBRL(result.required.monthlyTodayCents)} por mês em valores de hoje, corrigido pela ` +
    `inflação.`
  );
}

export function spendingCutSummary(result: SpendingCutResult): string {
  return (
    `Nessas premissas, investindo o valor economizado por ${formatMonths(result.months)}, você ` +
    `teria cerca de ${formatBRL(result.invested.finalNominalCents)} ` +
    `(${formatBRL(result.invested.finalTodayCents)} em valores de hoje). Guardado sem render, ` +
    `seriam ${formatBRL(result.notInvested.todayCents)} em valores de hoje.`
  );
}
