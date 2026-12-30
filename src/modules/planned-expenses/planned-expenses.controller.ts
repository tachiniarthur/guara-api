import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { DailyUserLimit } from "@/common/http";
import {
  type PlannedExpense,
  type PlannedExpenseListResponse,
  type PlannedExpenseSuggestionListResponse,
  type SpendingProjectionResponse,
  createPlannedExpenseRequestSchema,
  dismissPlannedExpenseSuggestionRequestSchema,
  plannedExpenseIdParamSchema,
  plannedExpenseListResponseSchema,
  plannedExpenseSchema,
  plannedExpenseSuggestionListResponseSchema,
  spendingProjectionQuerySchema,
  spendingProjectionResponseSchema,
  updatePlannedExpenseRequestSchema,
} from "@/shared/schemas";
import { PlannedExpensesService } from "./planned-expenses.service";

class PlannedExpenseDto extends createZodDto(plannedExpenseSchema) {}
class PlannedExpenseListDto extends createZodDto(plannedExpenseListResponseSchema) {}
class PlannedExpenseIdParamDto extends createZodDto(plannedExpenseIdParamSchema) {}
class CreatePlannedExpenseDto extends createZodDto(createPlannedExpenseRequestSchema) {}
class UpdatePlannedExpenseDto extends createZodDto(updatePlannedExpenseRequestSchema) {}
class SuggestionListDto extends createZodDto(plannedExpenseSuggestionListResponseSchema) {}
class DismissSuggestionDto extends createZodDto(dismissPlannedExpenseSuggestionRequestSchema) {}
class ProjectionQueryDto extends createZodDto(spendingProjectionQuerySchema) {}
class ProjectionDto extends createZodDto(spendingProjectionResponseSchema) {}

@ApiTags("planned-expenses")
@Controller("planned-expenses")
export class PlannedExpensesController {
  constructor(private readonly plannedExpenses: PlannedExpensesService) {}

  @Get()
  @ApiOperation({ summary: "Gastos futuros (gastos fixos que entram na projeção)" })
  @ZodResponse({ type: PlannedExpenseListDto })
  list(@CurrentUser() userId: string): Promise<PlannedExpenseListResponse> {
    return this.plannedExpenses.list(userId);
  }

  @Get("suggestions")
  @ApiOperation({
    summary: "Gastos que se repetiram 3 meses seguidos ou mais, para virar gasto futuro",
  })
  @ZodResponse({ type: SuggestionListDto })
  suggestions(@CurrentUser() userId: string): Promise<PlannedExpenseSuggestionListResponse> {
    return this.plannedExpenses.suggestions(userId);
  }

  @Post("suggestions/dismiss")
  @DailyUserLimit("planned-expense", 500)
  @HttpCode(204)
  @ApiOperation({ summary: '"Não é um gasto fixo": a sugestão não volta' })
  dismiss(@CurrentUser() userId: string, @Body() body: DismissSuggestionDto): Promise<void> {
    return this.plannedExpenses.dismiss(userId, body.merchantKey);
  }

  @Get("projection")
  @ApiOperation({
    summary: "Gastos fixos previstos dos próximos meses (assinaturas e gastos futuros)",
    description: "Só meses depois do atual: o mês atual mostra o que já foi gasto.",
  })
  @ZodResponse({ type: ProjectionDto })
  projection(
    @CurrentUser() userId: string,
    @Query() query: ProjectionQueryDto,
  ): Promise<SpendingProjectionResponse> {
    return this.plannedExpenses.projection(userId, query);
  }

  @Post()
  @DailyUserLimit("planned-expense", 500)
  @ApiOperation({ summary: "Cadastra um gasto futuro (ou aceita uma sugestão, com `merchantKey`)" })
  @ZodResponse({ status: 201, type: PlannedExpenseDto })
  create(
    @CurrentUser() userId: string,
    @Body() body: CreatePlannedExpenseDto,
  ): Promise<PlannedExpense> {
    return this.plannedExpenses.create(userId, body);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Edita um gasto futuro" })
  @ZodResponse({ type: PlannedExpenseDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: PlannedExpenseIdParamDto,
    @Body() body: UpdatePlannedExpenseDto,
  ): Promise<PlannedExpense> {
    return this.plannedExpenses.update(userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Apaga um gasto futuro" })
  remove(@CurrentUser() userId: string, @Param() params: PlannedExpenseIdParamDto): Promise<void> {
    return this.plannedExpenses.remove(userId, params.id);
  }
}
