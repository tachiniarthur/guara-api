import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type PlannedExpenseSuggestionsScreenResponse,
  type PlannedExpensesScreenResponse,
  type SpendingProjectionScreenResponse,
  plannedExpenseSuggestionsScreenResponseSchema,
  plannedExpensesScreenResponseSchema,
  spendingProjectionScreenResponseSchema,
} from "@/shared/schemas";
import { PlannedExpensesScreenService } from "./planned-expenses-screen.service";

class PlannedExpensesScreenDto extends createZodDto(plannedExpensesScreenResponseSchema) {}
class PlannedExpenseSuggestionsScreenDto extends createZodDto(
  plannedExpenseSuggestionsScreenResponseSchema,
) {}
class SpendingProjectionScreenDto extends createZodDto(spendingProjectionScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens/planned-expenses")
export class PlannedExpensesScreenController {
  constructor(private readonly plannedExpensesScreen: PlannedExpensesScreenService) {}

  @Get()
  @ApiOperation({ summary: "Gastos futuros cadastrados, com o total por mês" })
  @ZodResponse({ type: PlannedExpensesScreenDto })
  getOverview(@CurrentUser() userId: string): Promise<PlannedExpensesScreenResponse> {
    return this.plannedExpensesScreen.getOverview(userId);
  }

  @Get("suggestions")
  @ApiOperation({ summary: "Gastos que se repetem no extrato, para virar gasto futuro" })
  @ZodResponse({ type: PlannedExpenseSuggestionsScreenDto })
  getSuggestions(@CurrentUser() userId: string): Promise<PlannedExpenseSuggestionsScreenResponse> {
    return this.plannedExpensesScreen.getSuggestions(userId);
  }

  @Get("projection")
  @ApiOperation({ summary: "Gastos fixos previstos dos 12 meses depois do atual" })
  @ZodResponse({ type: SpendingProjectionScreenDto })
  getProjection(@CurrentUser() userId: string): Promise<SpendingProjectionScreenResponse> {
    return this.plannedExpensesScreen.getProjection(userId);
  }
}
