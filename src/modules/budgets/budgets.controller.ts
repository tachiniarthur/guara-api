import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type Budget,
  type BudgetListResponse,
  type BudgetSummaryResponse,
  budgetIdParamSchema,
  budgetListResponseSchema,
  budgetSchema,
  budgetSummaryQuerySchema,
  budgetSummaryResponseSchema,
  createBudgetRequestSchema,
  updateBudgetRequestSchema,
} from "@/shared/schemas";
import { BudgetsService } from "./budgets.service";

class BudgetDto extends createZodDto(budgetSchema) {}
class BudgetListDto extends createZodDto(budgetListResponseSchema) {}
class BudgetIdParamDto extends createZodDto(budgetIdParamSchema) {}
class CreateBudgetDto extends createZodDto(createBudgetRequestSchema) {}
class UpdateBudgetDto extends createZodDto(updateBudgetRequestSchema) {}
class BudgetSummaryQueryDto extends createZodDto(budgetSummaryQuerySchema) {}
class BudgetSummaryDto extends createZodDto(budgetSummaryResponseSchema) {}

@ApiTags("budgets")
@Controller("budgets")
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Get()
  @ApiOperation({ summary: "Tetos de gasto do usuário" })
  @ZodResponse({ type: BudgetListDto })
  list(@CurrentUser() userId: string): Promise<BudgetListResponse> {
    return this.budgets.list(userId);
  }

  @Get("summary")
  @ApiOperation({
    summary: "Cada teto no mês: gasto, restante, parte usada, projeção e status",
    description:
      "Sem conta conectada, o gasto e o que depende dele vêm null. Mês que o plano não mostra: 403 `PLAN_LIMIT_REACHED`.",
  })
  @ZodResponse({ type: BudgetSummaryDto })
  summary(
    @CurrentUser() userId: string,
    @Query() query: BudgetSummaryQueryDto,
  ): Promise<BudgetSummaryResponse> {
    return this.budgets.summary(userId, query.month);
  }

  @Post()
  @ApiOperation({ summary: "Cria um teto (por categoria de cima ou o total do mês)" })
  @ZodResponse({ status: 201, type: BudgetDto })
  create(@CurrentUser() userId: string, @Body() body: CreateBudgetDto): Promise<Budget> {
    return this.budgets.create(userId, body);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Muda o valor do teto" })
  @ZodResponse({ type: BudgetDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: BudgetIdParamDto,
    @Body() body: UpdateBudgetDto,
  ): Promise<Budget> {
    return this.budgets.update(userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Apaga o teto" })
  remove(@CurrentUser() userId: string, @Param() params: BudgetIdParamDto): Promise<void> {
    return this.budgets.remove(userId, params.id);
  }
}
