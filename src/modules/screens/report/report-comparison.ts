import { capitalize, monthName, withSign, wholeMoneyLabel, wholeMoneyValue } from "@/shared/format";
import type {
  ReportComparison,
  ReportTrend,
  SpendingDailyResponse,
  SpendingSummaryResponse,
} from "@/shared/schemas";

const COMPARED_CATEGORIES = 4;
/** Diferença menor que esta (em %) conta como igual. */
const SAME_THRESHOLD = 3;
const NO_HISTORY = "Ainda sem 3 meses de histórico para comparar";

/**
 * As categorias do mês contra a média dos 3 anteriores, e o total até hoje contra o mesmo dia do
 * mês passado (`previousMonth` é `null` quando o plano não mostra o mês passado).
 */
export function toReportComparison(
  summary: SpendingSummaryResponse,
  currentMonth: SpendingDailyResponse,
  previousMonth: SpendingDailyResponse | null,
): ReportComparison {
  const compared = summary.categories
    .map(({ name, spentCents, averageCents }) => ({
      name,
      spentCents,
      averageCents,
      gapCents: spentCents - (averageCents ?? 0),
    }))
    .filter(({ spentCents, averageCents }) => spentCents > 0 || (averageCents ?? 0) > 0)
    .sort((a, b) => Math.abs(b.gapCents) - Math.abs(a.gapCents))
    .slice(0, COMPARED_CATEGORIES);
  const rising = compared.find(
    ({ gapCents, averageCents }) => gapCents > 0 && (averageCents ?? 0) > 0,
  );
  const hasAverage = summary.categories.some(({ averageCents }) => averageCents !== null);
  return {
    title: previousMonth
      ? `Comparado com ${monthName(previousMonth.month)}`
      : "Comparado com a sua média",
    categories: compared.map(({ name, spentCents, averageCents }) => ({
      name,
      detail: describeAgainstAverage(spentCents, averageCents),
      ...toChange(spentCents, averageCents ?? 0),
    })),
    sameDay: previousMonth && toSameDay(currentMonth, previousMonth),
    conclusion: toConclusion(rising, hasAverage),
  };
}

/** `null` é "sem 3 meses de histórico"; 0, "tem histórico e não gastou nisso". */
function describeAgainstAverage(spentCents: number, averageCents: number | null): string {
  if (averageCents === null) return NO_HISTORY;
  if (averageCents <= 0) return "Sem gasto nos 3 meses anteriores";
  return `${wholeMoneyLabel(spentCents)} contra média de ${wholeMoneyLabel(averageCents)}`;
}

function toConclusion(
  rising: { name: string; gapCents: number } | undefined,
  hasAverage: boolean,
): ReportComparison["conclusion"] {
  if (rising) {
    return [
      { text: `${rising.name} é o gasto que mais subiu: `, isEmphasized: false },
      { text: `${wholeMoneyLabel(rising.gapCents)} acima`, isEmphasized: true },
      { text: " da média dos 3 meses anteriores.", isEmphasized: false },
    ];
  }
  const text = hasAverage ? "Nenhuma categoria acima da média dos 3 meses anteriores." : NO_HISTORY;
  return [{ text, isEmphasized: false }];
}

function toSameDay(
  currentMonth: SpendingDailyResponse,
  previousMonth: SpendingDailyResponse,
): NonNullable<ReportComparison["sameDay"]> {
  const lastDay = currentMonth.throughDay;
  const compare = (field: "incomeCents" | "spentCents") => {
    const currentCents = sumThrough(currentMonth, lastDay, field);
    const previousCents = sumThrough(previousMonth, lastDay, field);
    return {
      ...toChange(currentCents, previousCents),
      current: wholeMoneyValue(currentCents),
      previous: wholeMoneyValue(previousCents),
    };
  };
  return {
    caption: `Até o dia ${lastDay}, em cada mês`,
    currentMonth: capitalize(monthName(currentMonth.month)),
    previousMonth: capitalize(monthName(previousMonth.month)),
    income: compare("incomeCents"),
    spent: compare("spentCents"),
  };
}

function sumThrough(
  { days }: SpendingDailyResponse,
  lastDay: number,
  field: "incomeCents" | "spentCents",
): number {
  return days.filter(({ day }) => day <= lastDay).reduce((sum, day) => sum + day[field], 0);
}

function toChange(
  currentCents: number,
  previousCents: number,
): { changeLabel: string; trend: ReportTrend } {
  const isNew = previousCents <= 0 && currentCents > 0;
  if (isNew) return { changeLabel: "novo", trend: "new" };
  const percent =
    previousCents <= 0 ? 0 : Math.round(((currentCents - previousCents) / previousCents) * 100);
  if (Math.abs(percent) < SAME_THRESHOLD) return { changeLabel: "igual", trend: "same" };
  return {
    changeLabel: withSign(percent, `${Math.abs(percent)}%`),
    trend: percent > 0 ? "up" : "down",
  };
}
