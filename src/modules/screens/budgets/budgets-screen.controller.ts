import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type BudgetDetailScreenResponse,
  type BudgetOptionsScreenResponse,
  type BudgetPreviewScreenResponse,
  type BudgetsScreenResponse,
  budgetDetailScreenResponseSchema,
  budgetIdParamSchema,
  budgetOptionsScreenResponseSchema,
  budgetPreviewQuerySchema,
  budgetPreviewScreenResponseSchema,
  budgetsScreenResponseSchema,
} from "@/shared/schemas";
import { BudgetsScreenService } from "./budgets-screen.service";

class BudgetsScreenDto extends createZodDto(budgetsScreenResponseSchema) {}
class BudgetOptionsScreenDto extends createZodDto(budgetOptionsScreenResponseSchema) {}
class BudgetPreviewQueryDto extends createZodDto(budgetPreviewQuerySchema) {}
class BudgetPreviewScreenDto extends createZodDto(budgetPreviewScreenResponseSchema) {}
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

  @Get("options")
  @ApiOperation({ summary: "Categorias de gasto que ainda não têm teto" })
  @ZodResponse({ type: BudgetOptionsScreenDto })
  getOptions(@CurrentUser() userId: string): Promise<BudgetOptionsScreenResponse> {
    return this.budgetsScreen.getOptions(userId);
  }

  @Get("preview")
  @ApiOperation({ summary: "Como um teto ficaria com os gastos da categoria" })
  @ZodResponse({ type: BudgetPreviewScreenDto })
  preview(
    @CurrentUser() userId: string,
    @Query() query: BudgetPreviewQueryDto,
  ): Promise<BudgetPreviewScreenResponse> {
    return this.budgetsScreen.preview(userId, query);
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
