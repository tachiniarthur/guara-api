import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { ToolRegistry, defineTool } from "@/modules/ai";
import { brl, pct } from "@/shared/ai";
import { GoalsService } from "./goals.service";

/** Tools de metas para o Lobo Guará (só leitura). */
@Injectable()
export class GoalsAiTools implements OnModuleInit {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly goals: GoalsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(
      defineTool({
        name: "list_goals",
        label: "suas metas",
        description:
          "Metas do usuário: nome, alvo nominal na data e em valores de hoje, quanto já tem, % " +
          "do alvo, quanto falta, meses restantes e aporte mensal estimado (em valores de hoje), " +
          "com as premissas usadas. Valor atual null: o usuário não informou.",
        inputSchema: z.object({}),
        execute: async ({ userId }) => {
          const { data } = await this.goals.list(userId);
          return {
            goals: data.map((goal) => ({
              name: goal.name,
              target: brl(goal.targetCents),
              targetDate: goal.targetDate,
              targetInTodayMoney: brl(goal.targetTodayCents),
              current: brl(goal.progress.currentCents),
              progressPct: pct(goal.progress.pct),
              remaining: brl(goal.progress.remainingCents),
              achieved: goal.progress.achieved,
              monthsLeft: goal.progress.monthsLeft,
              estimatedMonthlyContribution: brl(
                goal.progress.requiredContribution?.monthlyTodayCents ?? null,
              ),
              assumptions: goal.assumptions && {
                annualReturnPct: pct(goal.assumptions.annualReturnPct),
                annualInflationPct: pct(goal.assumptions.annualInflationPct),
              },
            })),
            disclaimer: data[0]?.disclaimer ?? null,
          };
        },
      }),
    );
  }
}
