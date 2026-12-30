import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { InsightsService } from "@/modules/insights/insights.service";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { SubscriptionsService } from "@/modules/subscriptions/subscriptions.service";
import { addDaysToDayKey, addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import type {
  GoalResolvedInput,
  RetirementResolvedInput,
  RunSimulationRequest,
  SpendingCutResolvedInput,
  SpendingSuggestionsResponse,
} from "@/shared/schemas";

/** Categorias e assinaturas sugeridas no modo de corte. PROVISÓRIO. */
const SPENDING_SUGGESTIONS = 5;
/** Meses completos na média da categoria. PROVISÓRIO. */
const AVERAGE_MONTHS = 3;

export type ResolvedRun =
  | { kind: "retirement"; input: RetirementResolvedInput }
  | { kind: "goal"; input: GoalResolvedInput }
  | { kind: "spending_cut"; input: SpendingCutResolvedInput };

/** De onde vêm os números que a pessoa não digitou no simulador: carteira, gastos e assinaturas. */
@Injectable()
export class SimulationInputsService {
  constructor(
    private readonly investments: InvestmentsService,
    private readonly insights: InsightsService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  /**
   * Sugestões do modo "cortar um gasto" (E16): as maiores categorias pela média dos 3 meses
   * anteriores e as assinaturas ativas. Sem conta conectada, listas vazias.
   */
  async spendingSuggestions(
    userId: string,
    now = new Date(),
  ): Promise<SpendingSuggestionsResponse> {
    const [averages, subscriptions] = await Promise.all([
      this.categoryAverages(userId, now),
      this.subscriptions.list(userId, { status: "active" }, now),
    ]);
    return {
      hasAccounts: averages !== null,
      categories: (averages ?? [])
        .filter((item) => item.monthlyAverageCents > 0)
        .slice(0, SPENDING_SUGGESTIONS),
      subscriptions: subscriptions.data
        .map((item) => ({
          subscriptionId: item.id,
          name: item.name,
          monthlyAmountCents: item.monthlyAmountCents,
        }))
        .sort((a, b) => b.monthlyAmountCents - a.monthlyAmountCents)
        .slice(0, SPENDING_SUGGESTIONS),
    };
  }

  /**
   * Média por mês de cada categoria nos 3 meses completos antes do atual, da maior à menor.
   * `null` sem conta conectada.
   */
  private async categoryAverages(
    userId: string,
    now: Date,
  ): Promise<Array<{ categoryId: string; name: string; monthlyAverageCents: number }> | null> {
    const firstOfMonth = `${dayKeyInSaoPaulo(now).slice(0, 7)}-01`;
    const [{ hasAccounts }, totals] = await Promise.all([
      this.insights.monthly(userId, 1, now),
      this.insights.categoryTotals(userId, {
        from: addMonthsToDayKey(firstOfMonth, -AVERAGE_MONTHS),
        to: addDaysToDayKey(firstOfMonth, -1),
      }),
    ]);
    if (!hasAccounts) return null;
    return totals.flatMap(({ categoryId, name, spentCents }) =>
      categoryId
        ? [{ categoryId, name, monthlyAverageCents: Math.round(spentCents / AVERAGE_MONTHS) }]
        : [],
    );
  }

  /** Valor do corte: o informado ou o da origem (média da categoria ou assinatura). */
  private async resolveSpendingCut(
    userId: string,
    input: Extract<RunSimulationRequest, { kind: "spending_cut" }>["input"],
    now: Date,
  ): Promise<SpendingCutResolvedInput> {
    const invalid = (message: string) => AppException.invalidField("input", message);
    if (input.monthlyAmountCents !== undefined && input.source) {
      throw invalid("Informe o valor ou a origem do gasto, não os dois.");
    }
    if (input.monthlyAmountCents !== undefined) {
      return {
        monthlyAmountCents: input.monthlyAmountCents,
        months: input.months,
        description: input.description ?? null,
        source: null,
      };
    }
    if (!input.source) throw invalid("Informe o valor por mês ou de onde ele vem.");

    if (input.source.type === "subscription") {
      const { subscriptionId } = input.source;
      const list = await this.subscriptions.list(userId, {}, now);
      const subscription = list.data.find((item) => item.id === subscriptionId);
      if (!subscription) throw AppException.notFound("Não encontramos essa assinatura.");
      return {
        monthlyAmountCents: subscription.monthlyAmountCents,
        months: input.months,
        description: input.description ?? subscription.name,
        source: { type: "subscription", id: subscription.id, label: subscription.name },
      };
    }
    const { categoryId } = input.source;
    const averages = await this.categoryAverages(userId, now);
    if (!averages) throw invalid("Conecte um banco para usar os seus gastos no simulador.");
    const category = averages.find((item) => item.categoryId === categoryId);
    if (!category || category.monthlyAverageCents <= 0) {
      throw invalid("Não há gasto nessa categoria nos últimos 3 meses.");
    }
    return {
      monthlyAmountCents: category.monthlyAverageCents,
      months: input.months,
      description: input.description ?? category.name,
      source: { type: "category", id: category.categoryId, label: category.name },
    };
  }

  /** Entrada completa da simulação: o que falta sai da carteira ou dos gastos. */
  async resolve(userId: string, body: RunSimulationRequest, now: Date): Promise<ResolvedRun> {
    switch (body.kind) {
      case "retirement": {
        const { initialCents, desiredMonthlyIncomeCents, ...rest } = body.input;
        const fromPortfolio = initialCents === undefined;
        return {
          kind: "retirement",
          input: {
            ...rest,
            initialCents: fromPortfolio
              ? (await this.investments.investedValue(userId, now)).valueCents
              : initialCents,
            initialSource: fromPortfolio ? "portfolio" : "user",
            desiredMonthlyIncomeCents: desiredMonthlyIncomeCents ?? null,
          },
        };
      }
      case "goal":
        return {
          kind: "goal",
          input: {
            ...body.input,
            monthlyContributionCents: body.input.monthlyContributionCents ?? null,
          },
        };
      case "spending_cut":
        return {
          kind: "spending_cut",
          input: await this.resolveSpendingCut(userId, body.input, now),
        };
    }
  }
}
