import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { ToolRegistry, defineTool } from "@/modules/ai";
import { brl, pct } from "@/shared/ai";
import { ASSET_CLASS_LABELS } from "@/shared/portfolio";
import { assetClassSchema } from "@/shared/schemas";
import { InvestmentsService } from "./investments.service";

const MAX_POSITIONS = 50;

/** Tools da carteira para o Lobo Guará. Só os campos que respondem as perguntas. */
@Injectable()
export class InvestmentsAiTools implements OnModuleInit {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly investments: InvestmentsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(
      defineTool({
        name: "get_portfolio_summary",
        label: "sua carteira",
        description:
          "Resumo da carteira do usuário: valor investido, custo, ganho, rentabilidade, " +
          "patrimônio total (com bens) e a alocação por classe comparada ao alvo do perfil de " +
          "investidor.",
        inputSchema: z.object({}),
        execute: async ({ userId }) => {
          const [summary, allocation] = await Promise.all([
            this.investments.summary(userId),
            this.investments.allocation(userId),
          ]);
          return {
            invested: brl(summary.investedCents),
            cost: brl(summary.costCents),
            gain: brl(summary.gainCents),
            returnPct: pct(summary.returnPct),
            positionsWithoutValue: summary.unvaluedPositions,
            belongingsNet: brl(summary.belongings.netCents),
            totalNetWorth: brl(summary.totalNetWorthCents),
            investorProfile: allocation.profile,
            allocation: allocation.items.map((item) => ({
              assetClass: item.label,
              value: brl(item.valueCents),
              currentPct: pct(item.currentPct),
              targetPct: pct(item.targetPct),
              status: item.status,
            })),
          };
        },
      }),
    );
    this.registry.register(
      defineTool({
        name: "list_positions",
        label: "seus investimentos",
        description:
          `Posições da carteira, da maior para a menor (até ${MAX_POSITIONS}): nome, ticker, ` +
          "classe, valor atual, % da carteira e rentabilidade. Filtro opcional por classe.",
        inputSchema: z.object({ assetClass: assetClassSchema.optional() }),
        execute: async ({ userId }, { assetClass }) => {
          const { data } = await this.investments.list(userId, {
            groupBy: "none",
            sortBy: "value",
            order: "desc",
          });
          const positions = data.filter((p) => !assetClass || p.assetClass === assetClass);
          return {
            total: positions.length,
            positions: positions.slice(0, MAX_POSITIONS).map((position) => ({
              name: position.name,
              symbol: position.symbol,
              assetClass: ASSET_CLASS_LABELS[position.assetClass],
              value: brl(position.valueCents),
              valuedOn: position.valuedOn,
              portfolioPct: pct(position.portfolioPct),
              returnPct: pct(position.returnPct),
            })),
          };
        },
      }),
    );
  }
}
