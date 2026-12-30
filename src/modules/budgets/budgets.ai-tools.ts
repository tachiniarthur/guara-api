import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { ToolRegistry, defineTool } from "@/modules/ai";
import { brl, pct } from "@/shared/ai";
import { BudgetsService } from "./budgets.service";

/** Tools de tetos de gasto para o Lobo Guará (só leitura). */
@Injectable()
export class BudgetsAiTools implements OnModuleInit {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly budgets: BudgetsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(
      defineTool({
        name: "list_budgets",
        label: "seus tetos de gasto",
        description:
          "Tetos de gasto do usuário num mês (padrão: o atual): categoria (null = teto total), " +
          "limite, gasto, quanto resta (negativo depois do teto), % usado, projeção linear até o " +
          "fim do mês e status (ok abaixo de 80%, attention a partir de 80%, exceeded a partir " +
          "de 100%). Gasto null: nenhum banco conectado.",
        inputSchema: z.object({
          month: z
            .string()
            .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "no formato YYYY-MM")
            .optional(),
        }),
        execute: async ({ userId }, input) => {
          const summary = await this.budgets.summary(userId, input.month);
          return {
            month: summary.month,
            hasAccounts: summary.hasAccounts,
            budgets: summary.items.map((item) => ({
              category: item.budget.categoryId === null ? null : item.categoryName,
              limit: brl(item.budget.limitCents),
              spent: brl(item.spentCents),
              remaining: brl(item.remainingCents),
              usedPct: pct(item.usedPct),
              projected: brl(item.projectedCents),
              status: item.status,
            })),
          };
        },
      }),
    );
  }
}
