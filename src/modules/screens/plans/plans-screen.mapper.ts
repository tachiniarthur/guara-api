import type { CurrentPlan } from "@/common/plans";
import { monthKeyInSaoPaulo } from "@/shared/dates";
import { dateLabel, moneyLabel, moneyValue, monthName } from "@/shared/format";
import {
  ANNUAL_DISCOUNT_PERCENT,
  AVAILABLE_PLANS,
  type BillingPeriod,
  FEATURED_PLAN,
  PLAN_COMPARISON,
  PLAN_PITCHES,
  type PlanDefinition,
  type PlanPricing,
  type SellablePlan,
  bankCountLabel,
  planFeatures,
  planHighlights,
  planPricing,
} from "@/shared/plans";
import type { PlanCard, PlansScreenResponse } from "@/shared/schemas";

const PERIOD_LABELS: Record<BillingPeriod, string> = { monthly: "Mensal", annual: "Anual" };

interface PlansSources {
  /** `null` sem plano em vigor. */
  subscription: CurrentPlan | null;
  usedBanks: number;
  usedQuestions: number;
}

export function toPlansScreen(sources: PlansSources, now: Date): PlansScreenResponse {
  const { subscription, usedBanks } = sources;
  return {
    subtitle: subtitleOf(subscription),
    annualDiscountLabel: `${ANNUAL_DISCOUNT_PERCENT}% de desconto`,
    current: subscription && toCurrentPlan(subscription, sources, now),
    plans: AVAILABLE_PLANS.flatMap((plan) => {
      const pricing = planPricing(plan);
      return pricing ? [toPlanCard(plan, pricing, subscription, usedBanks)] : [];
    }),
    comparison: PLAN_COMPARISON.map(({ feature, valueOf }) => ({
      feature,
      values: AVAILABLE_PLANS.map((plan) => ({ planId: plan.id, label: valueOf(plan) })),
    })),
  };
}

function subtitleOf(subscription: CurrentPlan | null): string {
  if (!subscription) return "Escolha um plano para usar o Guará";
  const { name, limits } = subscription.plan;
  return `Você está no ${name}: ${bankCountLabel(limits.bankConnections)} e ${limits.aiQuestionsPerMonth} perguntas por mês`;
}

function toCurrentPlan(
  subscription: CurrentPlan,
  { usedBanks, usedQuestions }: PlansSources,
  now: Date,
): NonNullable<PlansScreenResponse["current"]> {
  const { plan, billingPeriod, status, currentPeriodEnd } = subscription;
  const { bankConnections, aiQuestionsPerMonth } = plan.limits;
  return {
    planId: plan.id,
    planName: plan.name,
    billingPeriod,
    renewalLabel: renewalLabel(subscription),
    nextChargeLabel:
      status === "active" && currentPeriodEnd ? dateLabel(currentPeriodEnd, "dd/MM") : null,
    banks: {
      used: usedBanks,
      limit: bankConnections,
      label: `${usedBanks} de ${bankConnections}`,
    },
    questions: {
      monthName: monthName(monthKeyInSaoPaulo(now)),
      label: `${usedQuestions} de ${aiQuestionsPerMonth}`,
      usedPct: (usedQuestions / aiQuestionsPerMonth) * 100,
    },
    billing: billingOf(plan, billingPeriod),
  };
}

function renewalLabel({ billingPeriod, status, currentPeriodEnd, endsAt }: CurrentPlan): string {
  const period = `Assinatura ${PERIOD_LABELS[billingPeriod].toLowerCase()}`;
  if (status === "canceled") {
    const end = endsAt ?? currentPeriodEnd;
    return end ? `${period} cancelada · vale até ${dateLabel(end)}` : `${period} cancelada`;
  }
  return currentPeriodEnd ? `${period} · renova em ${dateLabel(currentPeriodEnd)}` : period;
}

function billingOf(plan: PlanDefinition, period: BillingPeriod) {
  const pricing = planPricing(plan);
  const isAnnual = period === "annual";
  return {
    periodLabel: PERIOD_LABELS[period],
    priceLabel: pricing ? currentPriceLabel(pricing, isAnnual) : "Preço sob consulta",
    otherPeriod: isAnnual ? ("monthly" as const) : ("annual" as const),
    otherPeriodText: pricing ? otherPeriodText(plan.name, pricing, isAnnual) : "",
  };
}

function currentPriceLabel({ monthly, annual }: PlanPricing, isAnnual: boolean): string {
  return isAnnual
    ? `${moneyLabel(annual.totalCents)} por ano (${moneyLabel(annual.perMonthCents)}/mês)`
    : `${moneyLabel(monthly.priceCents)} por mês`;
}

function otherPeriodText(
  planName: string,
  { monthly, annual }: PlanPricing,
  isAnnual: boolean,
): string {
  if (isAnnual) {
    return `No mensal, o ${planName} custa ${moneyLabel(monthly.priceCents)} por mês, sem o desconto do anual.`;
  }
  return `No anual, o ${planName} sai por ${moneyLabel(annual.perMonthCents)}/mês, cobrado ${moneyLabel(annual.totalCents)} por ano: você economiza ${moneyLabel(annual.savingsCents)}.`;
}

function toPlanCard(
  plan: SellablePlan,
  { monthly, annual }: PlanPricing,
  subscription: CurrentPlan | null,
  usedBanks: number,
): PlanCard {
  const { bankConnections, aiQuestionsPerMonth } = plan.limits;
  return {
    id: plan.id,
    name: plan.name,
    pitch: PLAN_PITCHES[plan.id],
    isCurrent: plan.id === subscription?.plan.id,
    isFeatured: plan.id === FEATURED_PLAN,
    banksLabel: bankCountLabel(bankConnections),
    questionsLabel: `${aiQuestionsPerMonth} perguntas por mês ao Guará`,
    highlights: planHighlights(plan),
    features: planFeatures(plan),
    downgradeNotice:
      subscription && usedBanks > bankConnections ? downgradeNotice(bankConnections) : null,
    prices: {
      monthly: {
        perMonth: moneyValue(monthly.priceCents),
        chargeLabel: "cobrado todo mês",
        savingsLabel: null,
        spokenLabel: `${moneyLabel(monthly.priceCents)} por mês`,
      },
      annual: {
        perMonth: moneyValue(annual.perMonthCents),
        chargeLabel: `cobrado ${moneyLabel(annual.totalCents)} por ano`,
        savingsLabel: `Economize ${moneyLabel(annual.savingsCents)}`,
        spokenLabel: `${moneyLabel(annual.perMonthCents)} por mês no anual, cobrado ${moneyLabel(annual.totalCents)} por ano`,
      },
    },
  };
}

/** O que acontece com os bancos que não cabem no plano menor. */
function downgradeNotice(bankLimit: number): { short: string; long: string } {
  if (bankLimit === 1) {
    return {
      short: "Só 1 banco fica conectado.",
      long: "Para mudar, você escolhe qual banco fica conectado. Os outros param de atualizar.",
    };
  }
  return {
    short: `Só ${bankLimit} bancos ficam conectados.`,
    long: `Para mudar, você escolhe quais ${bankLimit} bancos ficam conectados. Os outros param de atualizar.`,
  };
}
