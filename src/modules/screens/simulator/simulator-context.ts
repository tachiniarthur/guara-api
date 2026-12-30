import { REAL_RETURN_BY_PROFILE } from "@/config/simulations.config";
import { addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { sinceFirstMovement } from "@/shared/spending";
import type {
  BelongingListResponse,
  CurrentInvestorProfileResponse,
  Goal,
  SpendingMonthlyResponse,
  SpendingSuggestionsResponse,
} from "@/shared/schemas";

/** Quantos meses fechados entram na média do que sobra. */
const SURPLUS_MONTHS = 3;
const MAX_CUT_SOURCES = 8;
const RETIREMENT_DESTINATION = { id: "retirement", label: "Aposentadoria" } as const;

/** Um gasto que dá para cortar: categoria (média de 3 meses) ou assinatura (valor por mês). */
export interface CutSource {
  id: string;
  kind: "category" | "subscription";
  name: string;
  monthlyCents: number;
}

/** O que o simulador sabe da pessoa. Ausente fica `null`: sem conta conectada não há entradas. */
export interface SimulatorContext {
  /** Dia 1º do mês que vem, quando começam os depósitos ("2027-01-01"). */
  firstMonth: string;
  /** Último mês fechado com lançamentos ("2026-12"). */
  lastClosedMonth: string | null;
  incomeCents: number | null;
  /** Média do que sobrou nos últimos meses fechados; negativa se faltou. */
  averageSurplusCents: number | null;
  investedCents: number;
  /** Valor dos imóveis menos o que falta pagar deles. */
  propertiesCents: number;
  /** Inflação ao ano em uso; `null` enquanto a taxa não foi salva. */
  annualInflationPct: string | null;
  profileLabel: string;
  realReturnPct: number;
  /** Metas ainda não atingidas. */
  openGoals: Goal[];
  /** A meta em aberto com "reserva" no nome. */
  reserve: Goal | null;
  /** A meta que abre preenchida na aba de objetivo. */
  mainGoal: Goal | null;
  cutSources: CutSource[];
  subscriptions: SpendingSuggestionsResponse["subscriptions"];
  cutDestinations: { id: string; label: string }[];
}

export interface SimulatorSources {
  investedCents: number;
  suggestions: SpendingSuggestionsResponse;
  monthly: SpendingMonthlyResponse;
  investorProfile: CurrentInvestorProfileResponse["profile"];
  belongings: BelongingListResponse["data"];
  goals: Goal[];
  annualInflationPct: string | null;
}

/** Junta os números da pessoa que as três simulações usam. */
export function toSimulatorContext(sources: SimulatorSources, now: Date): SimulatorContext {
  const { suggestions, investorProfile } = sources;
  // O mês atual ainda está correndo: não conta como mês fechado.
  const closedMonths = sinceFirstMovement(sources.monthly.months.slice(0, -1));
  const lastClosed = closedMonths.at(-1);
  const openGoals = sources.goals.filter((goal) => !goal.progress.achieved);
  const reserve = openGoals.find((goal) => /reserva/i.test(goal.name)) ?? null;

  return {
    firstMonth: addMonthsToDayKey(`${dayKeyInSaoPaulo(now).slice(0, 7)}-01`, 1),
    lastClosedMonth: lastClosed?.month ?? null,
    incomeCents: lastClosed?.incomeCents ?? null,
    averageSurplusCents: averageBalance(closedMonths.slice(-SURPLUS_MONTHS)),
    investedCents: sources.investedCents,
    propertiesCents: sources.belongings
      .filter((belonging) => belonging.kind === "real_estate")
      .reduce((total, belonging) => total + (belonging.netCents ?? 0), 0),
    annualInflationPct: sources.annualInflationPct,
    profileLabel: investorProfile?.label ?? "não definido",
    realReturnPct: REAL_RETURN_BY_PROFILE[investorProfile?.profile ?? "moderate"],
    openGoals,
    reserve,
    mainGoal: openGoals.find((goal) => goal !== reserve) ?? openGoals[0] ?? null,
    cutSources: toCutSources(suggestions),
    subscriptions: suggestions.subscriptions,
    cutDestinations: [
      RETIREMENT_DESTINATION,
      ...openGoals.map((goal) => ({ id: goal.id, label: goal.name })),
    ],
  };
}

function averageBalance(months: SpendingMonthlyResponse["months"]): number | null {
  const balances = months.flatMap((row) => (row.balanceCents === null ? [] : [row.balanceCents]));
  if (balances.length === 0) return null;
  return Math.round(balances.reduce((total, cents) => total + cents, 0) / balances.length);
}

function toCutSources({ categories, subscriptions }: SpendingSuggestionsResponse): CutSource[] {
  return [
    ...categories.map((category) => ({
      id: category.categoryId,
      kind: "category" as const,
      name: category.name,
      monthlyCents: category.monthlyAverageCents,
    })),
    ...subscriptions.map((subscription) => ({
      id: subscription.subscriptionId,
      kind: "subscription" as const,
      name: subscription.name,
      monthlyCents: subscription.monthlyAmountCents,
    })),
  ].slice(0, MAX_CUT_SOURCES);
}
