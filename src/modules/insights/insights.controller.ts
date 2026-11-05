import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import {
  type SpendingCategoryResponse,
  type SpendingMonthlyResponse,
  type SpendingDailyResponse,
  type SpendingSummaryResponse,
  spendingCategoryParamSchema,
  spendingCategoryQuerySchema,
  spendingCategoryResponseSchema,
  spendingMonthQuerySchema,
  spendingMonthlyQuerySchema,
  spendingMonthlyResponseSchema,
  spendingDailyResponseSchema,
  spendingSummaryResponseSchema,
} from "@/shared/schemas";
import { InsightsService } from "./insights.service";

class SpendingMonthQueryDto extends createZodDto(spendingMonthQuerySchema) {}
class SpendingSummaryDto extends createZodDto(spendingSummaryResponseSchema) {}
class SpendingDailyDto extends createZodDto(spendingDailyResponseSchema) {}
class SpendingMonthlyQueryDto extends createZodDto(spendingMonthlyQuerySchema) {}
class SpendingMonthlyDto extends createZodDto(spendingMonthlyResponseSchema) {}
class SpendingCategoryParamDto extends createZodDto(spendingCategoryParamSchema) {}
class SpendingCategoryQueryDto extends createZodDto(spendingCategoryQuerySchema) {}
class SpendingCategoryDto extends createZodDto(spendingCategoryResponseSchema) {}

/**
 * O plano corta o que essas rotas mostram: o Básico só o mês atual (403 `PLAN_LIMIT_REACHED`,
 * `reports`); o Plus, os últimos 12 meses (`history`). O gráfico mês a mês só encurta.
 */
@ApiTags("insights")
@Controller("insights/spending")
export class InsightsController {
  constructor(
    private readonly insights: InsightsService,
    private readonly plans: PlanLimitsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: "Para onde foi o dinheiro no mês",
    description:
      "Gasto, receita e saldo; gasto por categoria (subcategorias na categoria mãe) com a parte do total e a variação contra a média dos 3 meses anteriores; maiores estabelecimentos. Sem conta conectada, os totais vêm null.",
  })
  @ZodResponse({ type: SpendingSummaryDto })
  async summary(
    @CurrentUser() userId: string,
    @Query() query: SpendingMonthQueryDto,
  ): Promise<SpendingSummaryResponse> {
    if (query.month) await this.plans.assertMonth(userId, query.month);
    return this.insights.spending(userId, query.month);
  }

  @Get("daily")
  @ApiOperation({
    summary: "Entradas e saídas de cada dia do mês",
    description:
      "Do dia 1 até hoje (ou o mês inteiro, se já fechou), com as mesmas regras do resumo: gasto menos estornos, receita sem transferências entre contas próprias. Sem conta conectada, `days` vem vazio.",
  })
  @ZodResponse({ type: SpendingDailyDto })
  async daily(
    @CurrentUser() userId: string,
    @Query() query: SpendingMonthQueryDto,
  ): Promise<SpendingDailyResponse> {
    if (query.month) await this.plans.assertMonth(userId, query.month);
    return this.insights.daily(userId, query.month);
  }

  @Get("monthly")
  @ApiOperation({ summary: "Gasto e receita mês a mês (o atual incluso)" })
  @ZodResponse({ type: SpendingMonthlyDto })
  async monthly(
    @CurrentUser() userId: string,
    @Query() query: SpendingMonthlyQueryDto,
  ): Promise<SpendingMonthlyResponse> {
    const { limit } = await this.plans.check(userId, PlanFeature.HISTORY);
    return this.insights.monthly(
      userId,
      limit === null ? query.months : Math.min(query.months, limit),
    );
  }

  @Get("categories/:id")
  @ApiOperation({
    summary: "Lançamentos de uma categoria no mês",
    description: "Inclui as subcategorias. `uncategorized` traz os lançamentos sem categoria.",
  })
  @ZodResponse({ type: SpendingCategoryDto })
  async category(
    @CurrentUser() userId: string,
    @Param() params: SpendingCategoryParamDto,
    @Query() query: SpendingCategoryQueryDto,
  ): Promise<SpendingCategoryResponse> {
    if (query.month) await this.plans.assertMonth(userId, query.month);
    return this.insights.category(userId, params.id, query);
  }
}
