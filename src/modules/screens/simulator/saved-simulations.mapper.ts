import { dateLabel, wholeMoneyLabel } from "@/shared/format";
import type { SavedSimulation, SavedSimulationsScreenResponse } from "@/shared/schemas";
import { perMonthLabel } from "./simulator-view";

const KIND_LABELS: Record<SavedSimulation["kind"], string> = {
  retirement: "Aposentadoria",
  goal: "Objetivo",
  spending_cut: "Corte de gasto",
};

/** As simulações da conta como a lista mostra, cada uma com o valor que a pessoa viu ao salvar. */
export function toSavedSimulationsScreen(
  simulations: SavedSimulation[],
): SavedSimulationsScreenResponse {
  return {
    data: simulations.map((simulation) => ({
      id: simulation.id,
      kind: simulation.kind,
      kindLabel: KIND_LABELS[simulation.kind],
      name: simulation.name,
      value: perMonthLabel(monthlyCents(simulation)),
      summary: summaryOf(simulation),
      savedLabel: `Salva em ${dateLabel(simulation.createdAt)}`,
    })),
  };
}

function monthlyCents(simulation: SavedSimulation): number | null {
  switch (simulation.kind) {
    case "goal":
      return (
        simulation.input.monthlyContributionCents ??
        simulation.result.required?.monthlyTodayCents ??
        null
      );
    case "spending_cut":
      return simulation.input.monthlyAmountCents;
    case "retirement":
      return simulation.input.monthlyContributionCents;
  }
}

function summaryOf(simulation: SavedSimulation): string {
  switch (simulation.kind) {
    case "goal":
      return `${wholeMoneyLabel(simulation.input.targetCents)} em ${simulation.input.months} meses`;
    case "spending_cut": {
      const { description, months } = simulation.input;
      return `${description ? `${description} · ` : ""}por ${months} meses`;
    }
    case "retirement": {
      const { retirementAge, desiredMonthlyIncomeCents } = simulation.input;
      const age = `aos ${retirementAge} anos`;
      return desiredMonthlyIncomeCents === null
        ? age
        : `${age} · renda de ${wholeMoneyLabel(desiredMonthlyIncomeCents)}`;
    }
  }
}
