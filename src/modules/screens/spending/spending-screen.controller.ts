import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type CategoryScreenResponse,
  type SpendingScreenResponse,
  categoryScreenResponseSchema,
  screenMonthQuerySchema,
  spendingCategoryParamSchema,
  spendingScreenResponseSchema,
} from "@/shared/schemas";
import { CategoryScreenService } from "./category-screen.service";
import { SpendingScreenService } from "./spending-screen.service";

class ScreenMonthQueryDto extends createZodDto(screenMonthQuerySchema) {}
class SpendingScreenDto extends createZodDto(spendingScreenResponseSchema) {}
class CategoryScreenParamDto extends createZodDto(spendingCategoryParamSchema) {}
class CategoryScreenDto extends createZodDto(categoryScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens/spending")
export class SpendingScreenController {
  constructor(
    private readonly spendingScreen: SpendingScreenService,
    private readonly categoryScreen: CategoryScreenService,
  ) {}

  @Get()
  @ApiOperation({
    summary: "Gastos: tudo o que a tela mostra num mês, já calculado e formatado",
    description:
      "Mês fora do plano: 403 `PLAN_LIMIT_REACHED`. As comparações com meses anteriores só encurtam.",
  })
  @ZodResponse({ type: SpendingScreenDto })
  get(
    @CurrentUser() userId: string,
    @Query() query: ScreenMonthQueryDto,
  ): Promise<SpendingScreenResponse> {
    return this.spendingScreen.get(userId, query.month);
  }

  @Get("categories/:id")
  @ApiOperation({
    summary: "Uma categoria no mês: total, teto, subcategorias e lançamentos por dia",
  })
  @ZodResponse({ type: CategoryScreenDto })
  getCategory(
    @CurrentUser() userId: string,
    @Param() params: CategoryScreenParamDto,
    @Query() query: ScreenMonthQueryDto,
  ): Promise<CategoryScreenResponse> {
    return this.categoryScreen.get(userId, params.id, query.month);
  }
}
