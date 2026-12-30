import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { ToolRegistry, defineTool } from "@/modules/ai";
import { brl, pct } from "@/shared/ai";
import { type SimulationRun, runSimulationRequestSchema } from "@/shared/schemas";
import { SimulationsService } from "./simulations.service";

const reais = z.number().min(0).max(1_000_000_000_000);

/**
 * Entrada da simulação para o modelo: plana e em reais (centavos confundem). Vira o body de
 * `POST /v1/simulations/run` e passa pela mesma validação.
 */
const runInput = z.object({
  kind: z
    .enum(["retirement", "goal", "spending_cut"])
    .describe(
      "retirement: aposentadoria; goal: objetivo com valor e prazo; spending_cut: cortar um gasto",
    ),
  currentAge: z.number().int().optional().describe("retirement: idade atual"),
  retirementAge: z.number().int().optional().describe("retirement: idade para se aposentar"),
  incomeUntilAge: z
    .number()
    .int()
    .optional()
    .describe("retirement: até que idade a renda dura (padrão 90)"),
  desiredMonthlyIncomeReais: reais
    .optional()
    .describe("retirement: renda mensal desejada, em reais de hoje"),
  targetReais: reais.optional().describe("goal: valor do objetivo, em reais de hoje"),
  monthlyAmountReais: reais.optional().describe("spending_cut: quanto deixa de gastar por mês"),
  months: z.number().int().optional().describe("goal e spending_cut: prazo em meses"),
  initialReais: reais
    .optional()
    .describe("retirement e goal: quanto já tem (retirement, padrão: o investido na carteira)"),
  monthlyContributionReais: reais
    .optional()
    .describe("retirement e goal: aporte mensal em reais de hoje"),
  annualReturnPct: z
    .string()
    .optional()
    .describe('Rentabilidade em % ao ano, com ponto ("10.5"). Sem ela, o padrão do prazo'),
  annualInflationPct: z
    .string()
    .optional()
    .describe("Inflação em % ao ano. Padrão: IPCA de 12 meses"),
});

const cents = (value: number | undefined) =>
  value === undefined ? undefined : Math.round(value * 100);

function toRequest(input: z.output<typeof runInput>): unknown {
  const assumptions =
    input.annualReturnPct === undefined && input.annualInflationPct === undefined
      ? undefined
      : { annualReturnPct: input.annualReturnPct, annualInflationPct: input.annualInflationPct };
  const byKind = {
    retirement: {
      currentAge: input.currentAge,
      retirementAge: input.retirementAge,
      incomeUntilAge: input.incomeUntilAge,
      initialCents: cents(input.initialReais),
      monthlyContributionCents: cents(input.monthlyContributionReais),
      desiredMonthlyIncomeCents: cents(input.desiredMonthlyIncomeReais),
    },
    goal: {
      targetCents: cents(input.targetReais),
      months: input.months,
      initialCents: cents(input.initialReais),
      monthlyContributionCents: cents(input.monthlyContributionReais),
    },
    spending_cut: { monthlyAmountCents: cents(input.monthlyAmountReais), months: input.months },
  }[input.kind];
  // Sem as chaves `undefined`: o schema da API é estrito.
  return JSON.parse(JSON.stringify({ kind: input.kind, input: byKind, assumptions })) as unknown;
}

function runView(
  run: Pick<SimulationRun, "kind" | "summary" | "assumptions" | "result" | "disclaimer">,
) {
  const suggestion = run.result.goalSuggestion;
  return {
    kind: run.kind,
    summary: run.summary,
    goalTarget: {
      inTodayMoney: brl(suggestion.targetTodayCents),
      nominalAtEnd: brl(suggestion.targetNominalCents),
      months: suggestion.months,
    },
    assumptions: {
      annualReturnPct: pct(run.assumptions.annualReturnPct),
      annualInflationPct: pct(run.assumptions.annualInflationPct),
      annualReturnReason: run.assumptions.annualReturnReason,
    },
    disclaimer: run.disclaimer,
  };
}

/** Tools do simulador para o Lobo Guará: simulações salvas e uma simulação nova (sem salvar). */
@Injectable()
export class SimulationsAiTools implements OnModuleInit {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly simulations: SimulationsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(
      defineTool({
        name: "list_simulations",
        label: "suas simulações",
        description:
          "Simulações salvas pelo usuário (aposentadoria, objetivo, cortar um gasto), com o " +
          "resumo de cada uma, recalculado com as premissas salvas.",
        inputSchema: z.object({}),
        execute: async ({ userId }) => {
          const { data } = await this.simulations.list(userId);
          return {
            simulations: data.map((simulation) => ({
              name: simulation.name,
              createdAt: simulation.createdAt,
              ...runView(simulation),
            })),
          };
        },
      }),
    );
    this.registry.register(
      defineTool({
        name: "run_simulation",
        label: "uma simulação",
        description:
          "Roda uma simulação sem salvar. Valores em reais. Aposentadoria: currentAge e " +
          "retirementAge. Objetivo: targetReais e months. Cortar um gasto: monthlyAmountReais e " +
          "months. Sem premissas, usa o padrão do prazo (CDI até 5 anos; acima, taxa real de " +
          "longo prazo + inflação) e diz qual usou.",
        inputSchema: runInput,
        execute: async ({ userId }, input) => {
          const body = runSimulationRequestSchema.parse(toRequest(input));
          return runView(await this.simulations.run(userId, body));
        },
      }),
    );
  }
}
