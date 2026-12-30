import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { DailyUserLimit } from "@/common/http";
import {
  type CategoryRule,
  type CategoryRuleListResponse,
  categoryRuleIdParamSchema,
  categoryRuleListResponseSchema,
  categoryRuleSchema,
  createCategoryRuleRequestSchema,
  applyCategoryRuleResponseSchema,
  updateCategoryRuleRequestSchema,
} from "@/shared/schemas";
import { CategoryRulesService } from "./category-rules.service";

class CategoryRuleDto extends createZodDto(categoryRuleSchema) {}
class CategoryRuleListDto extends createZodDto(categoryRuleListResponseSchema) {}
class CategoryRuleIdParamDto extends createZodDto(categoryRuleIdParamSchema) {}
class CreateCategoryRuleDto extends createZodDto(createCategoryRuleRequestSchema) {}
class UpdateCategoryRuleDto extends createZodDto(updateCategoryRuleRequestSchema) {}
class ApplyRuleDto extends createZodDto(applyCategoryRuleResponseSchema) {}

@ApiTags("categories")
@Controller("category-rules")
export class CategoryRulesController {
  constructor(private readonly rules: CategoryRulesService) {}

  @Get()
  @ApiOperation({ summary: "Regras de categorização do usuário" })
  @ZodResponse({ type: CategoryRuleListDto })
  list(@CurrentUser() userId: string): Promise<CategoryRuleListResponse> {
    return this.rules.list(userId);
  }

  @Post()
  @ApiOperation({
    summary: "Cria uma regra",
    description:
      "Casa pelo estabelecimento (igual) ou por um texto na descrição, opcionalmente numa conta e numa faixa de valor. Vale para os próximos lançamentos.",
  })
  @ZodResponse({ status: 201, type: CategoryRuleDto })
  create(
    @CurrentUser() userId: string,
    @Body() body: CreateCategoryRuleDto,
  ): Promise<CategoryRule> {
    return this.rules.create(userId, body);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Altera uma regra" })
  @ZodResponse({ type: CategoryRuleDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: CategoryRuleIdParamDto,
    @Body() body: UpdateCategoryRuleDto,
  ): Promise<CategoryRule> {
    return this.rules.update(userId, params.id, body);
  }

  @Post(":id/apply")
  @DailyUserLimit("apply-rule", 100)
  @HttpCode(202)
  @ApiOperation({
    summary: "Reaplica a regra nos lançamentos dos últimos 90 dias",
    description: "Roda num job; categoria escolhida à mão nunca muda.",
  })
  @ZodResponse({ status: 202, type: ApplyRuleDto })
  apply(
    @CurrentUser() userId: string,
    @Param() params: CategoryRuleIdParamDto,
  ): Promise<{ queued: true }> {
    return this.rules.apply(userId, params.id);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Apaga uma regra" })
  remove(@CurrentUser() userId: string, @Param() params: CategoryRuleIdParamDto): Promise<void> {
    return this.rules.remove(userId, params.id);
  }
}
