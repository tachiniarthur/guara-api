import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { ToolRegistry, defineTool } from "@/modules/ai";
import { brl, pct } from "@/shared/ai";
import { subscriptionStatusSchema } from "@/shared/schemas";
import { SubscriptionsService } from "./subscriptions.service";

/** Tools de assinaturas para o Lobo Guará (só leitura). */
@Injectable()
export class SubscriptionsAiTools implements OnModuleInit {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(
      defineTool({
        name: "list_subscriptions",
        label: "suas assinaturas",
        description:
          "Assinaturas e cobranças recorrentes do usuário (detectadas nos lançamentos ou " +
          "cadastradas à mão): nome, valor, período (monthly/yearly), valor por mês, última e " +
          "próxima cobrança (estimada), aumento de preço e status (active, stopped = sem " +
          "cobrança há 2 períodos, ignored = o usuário disse que não é assinatura). Sem filtro: " +
          "ativas e paradas. monthlyTotal soma as ativas.",
        inputSchema: z.object({ status: subscriptionStatusSchema.optional() }),
        execute: async ({ userId }, input) => {
          const { data, monthlyTotalCents } = await this.subscriptions.list(userId, input);
          return {
            monthlyTotal: brl(monthlyTotalCents),
            subscriptions: data.map((item) => ({
              name: item.name,
              amount: brl(item.amountCents),
              period: item.period,
              perMonth: brl(item.monthlyAmountCents),
              lastChargeOn: item.lastChargeOn,
              nextChargeOn: item.nextChargeOn,
              priceIncrease: item.priceIncrease && {
                previous: brl(item.priceIncrease.previousAmountCents),
                changedOn: item.priceIncrease.changedOn,
                pct: pct(item.priceIncrease.pct),
              },
              status: item.status,
              source: item.source,
            })),
          };
        },
      }),
    );
  }
}
