import { SimulationsService } from "@/modules/simulations/simulations.service";
import type { CreateSimulationRequest } from "@/shared/schemas";
import type { Seeder } from "./seeder";

/**
 * Simulações salvas (aposentadoria, viagem, cortar delivery), pelo serviço do simulador: as
 * premissas são resolvidas como numa simulação de verdade (taxas de referência e carteira).
 */
export const SimulationsSeeder: Seeder = {
  name: "SimulationsSeeder",
  async run({ app, userId, now, data: { portfolio }, log }) {
    const service = app.get(SimulationsService, { strict: false });
    const invested = portfolio.positions.reduce((sum, item) => sum + item.manualValueCents, 0);
    let saved = 0;
    for (const simulation of portfolio.simulations) {
      const body: CreateSimulationRequest =
        simulation.kind === "retirement"
          ? {
              kind: "retirement",
              name: simulation.name,
              input: { ...simulation.input, incomeUntilAge: 90, initialCents: invested },
            }
          : simulation.kind === "goal"
            ? { kind: "goal", name: simulation.name, input: simulation.input }
            : { kind: "spending_cut", name: simulation.name, input: simulation.input };
      await service.create(userId, body, now);
      saved += 1;
    }
    log(`${saved} simulações`);
  },
};
