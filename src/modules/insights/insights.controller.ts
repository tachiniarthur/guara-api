import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type SpendingCategoryResponse,
  type SpendingMonthlyResponse,
  type SpendingSummaryResponse,
  spendingCategoryParamSchema,
  spendingCategoryQuerySchema,
  spendingCategoryResponseSchema,
  spendingMonthQuerySchema,
  spendingMonthlyQuerySchema,
  spendingMonthlyResponseSchema,
  spendingSummaryResponseSchema,
} from "@/shared/schemas";
import { InsightsService } from "./insights.service";

class SpendingMonthQueryDto extends createZodDto(spendingMonthQuerySchema) {}
class SpendingSummaryDto extends createZodDto(spendingSummaryResponseSchema) {}
class SpendingMonthlyQueryDto extends createZodDto(spendingMonthlyQuerySchema) {}
class SpendingMonthlyDto extends createZodDto(spendingMonthlyResponseSchema) {}
class SpendingCategoryParamDto extends createZodDto(spendingCategoryParamSchema) {}
class SpendingCategoryQueryDto extends createZodDto(spendingCategoryQuerySchema) {}
class SpendingCategoryDto extends createZodDto(spendingCategoryResponseSchema) {}

@ApiTags("insights")
@Controller("insights/spending")
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get()
  @ApiOperation({
    summary: "Para onde foi o dinheiro no mês",
    description:
      "Gasto, receita e saldo; gasto por categoria (subcategorias na categoria mãe) com a parte do total e a variação contra a média dos 3 meses anteriores; maiores estabelecimentos. Sem conta conectada, os totais vêm null.",
  })
  @ZodResponse({ type: SpendingSummaryDto })
  summary(
    @CurrentUser() userId: string,
    @Query() query: SpendingMonthQueryDto,
  ): Promise<SpendingSummaryResponse> {
    return this.insights.spending(userId, query.month);
  }

  @Get("monthly")
  @ApiOperation({ summary: "Gasto e receita mês a mês (o atual incluso)" })
  @ZodResponse({ type: SpendingMonthlyDto })
  monthly(
    @CurrentUser() userId: string,
    @Query() query: SpendingMonthlyQueryDto,
  ): Promise<SpendingMonthlyResponse> {
    return this.insights.monthly(userId, query.months);
  }

  @Get("categories/:id")
  @ApiOperation({
    summary: "Lançamentos de uma categoria no mês",
    description: "Inclui as subcategorias. `uncategorized` traz os lançamentos sem categoria.",
  })
  @ZodResponse({ type: SpendingCategoryDto })
  category(
    @CurrentUser() userId: string,
    @Param() params: SpendingCategoryParamDto,
    @Query() query: SpendingCategoryQueryDto,
  ): Promise<SpendingCategoryResponse> {
    return this.insights.category(userId, params.id, query);
  }
}
