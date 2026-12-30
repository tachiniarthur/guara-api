import { Controller, Get, Param } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type BudgetDetailScreenResponse,
  type BudgetsScreenResponse,
  budgetDetailScreenResponseSchema,
  budgetIdParamSchema,
  budgetsScreenResponseSchema,
} from "@/shared/schemas";
import { BudgetsScreenService } from "./budgets-screen.service";

class BudgetsScreenDto extends createZodDto(budgetsScreenResponseSchema) {}
class BudgetIdParamDto extends createZodDto(budgetIdParamSchema) {}
class BudgetDetailScreenDto extends createZodDto(budgetDetailScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens/budgets")
export class BudgetsScreenController {
  constructor(private readonly budgetsScreen: BudgetsScreenService) {}

  @Get()
  @ApiOperation({ summary: "Tetos por categoria do mês atual" })
  @ZodResponse({ type: BudgetsScreenDto })
  list(@CurrentUser() userId: string): Promise<BudgetsScreenResponse> {
    return this.budgetsScreen.list(userId);
  }

  @Get(":id")
  @ApiOperation({ summary: "Um teto: histórico, avisos e os lançamentos que contaram" })
  @ZodResponse({ type: BudgetDetailScreenDto })
  get(
    @CurrentUser() userId: string,
    @Param() params: BudgetIdParamDto,
  ): Promise<BudgetDetailScreenResponse> {
    return this.budgetsScreen.get(userId, params.id);
  }
}
