import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { PlanFeature, RequiresFeature } from "@/common/plans";
import {
  type GoalPositionOptionsResponse,
  type GoalPreviewResponse,
  type GoalScreenResponse,
  type GoalsScreenResponse,
  goalIdParamSchema,
  goalPositionOptionsResponseSchema,
  goalPreviewQuerySchema,
  goalPreviewResponseSchema,
  goalScreenResponseSchema,
  goalsScreenResponseSchema,
} from "@/shared/schemas";
import { GoalsScreenService } from "./goals-screen.service";

class GoalsScreenDto extends createZodDto(goalsScreenResponseSchema) {}
class GoalPositionOptionsDto extends createZodDto(goalPositionOptionsResponseSchema) {}
class GoalPreviewQueryDto extends createZodDto(goalPreviewQuerySchema) {}
class GoalPreviewDto extends createZodDto(goalPreviewResponseSchema) {}
class GoalIdParamDto extends createZodDto(goalIdParamSchema) {}
class GoalScreenDto extends createZodDto(goalScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens/goals")
@RequiresFeature(PlanFeature.GOALS)
export class GoalsScreenController {
  constructor(private readonly goalsScreen: GoalsScreenService) {}

  @Get()
  @ApiOperation({ summary: "Metas com o progresso, o resumo e o uso do plano" })
  @ZodResponse({ type: GoalsScreenDto })
  getOverview(@CurrentUser() userId: string): Promise<GoalsScreenResponse> {
    return this.goalsScreen.getOverview(userId);
  }

  @Get("position-options")
  @ApiOperation({ summary: "Posições da carteira para escolher numa meta" })
  @ZodResponse({ type: GoalPositionOptionsDto })
  listPositionOptions(@CurrentUser() userId: string): Promise<GoalPositionOptionsResponse> {
    return this.goalsScreen.listPositionOptions(userId);
  }

  @Get("preview")
  @ApiOperation({ summary: "Prévia de uma meta nova: conta simples, sem rendimento" })
  @ZodResponse({ type: GoalPreviewDto })
  preview(
    @CurrentUser() userId: string,
    @Query() query: GoalPreviewQueryDto,
  ): Promise<GoalPreviewResponse> {
    return this.goalsScreen.preview(userId, query);
  }

  @Get(":id")
  @ApiOperation({ summary: "Uma meta, com marcos, posições e as premissas da estimativa" })
  @ZodResponse({ type: GoalScreenDto })
  getGoal(
    @CurrentUser() userId: string,
    @Param() params: GoalIdParamDto,
  ): Promise<GoalScreenResponse> {
    return this.goalsScreen.getGoal(userId, params.id);
  }
}
