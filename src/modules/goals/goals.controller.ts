import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { PlanFeature, RequiresFeature } from "@/common/plans";
import {
  type Goal,
  type GoalListResponse,
  createGoalRequestSchema,
  goalIdParamSchema,
  goalListResponseSchema,
  goalSchema,
  updateGoalRequestSchema,
} from "@/shared/schemas";
import { GoalsService } from "./goals.service";

class GoalDto extends createZodDto(goalSchema) {}
class GoalListDto extends createZodDto(goalListResponseSchema) {}
class GoalIdParamDto extends createZodDto(goalIdParamSchema) {}
class CreateGoalDto extends createZodDto(createGoalRequestSchema) {}
class UpdateGoalDto extends createZodDto(updateGoalRequestSchema) {}

const PROGRESS_NOTE =
  "Progresso pelo valor informado (`manual`) ou pela soma do valor atual das posições " +
  "vinculadas (`positions`; uma posição conta para uma meta só). Alvo de hoje e aporte " +
  "estimado pelas premissas padrão, como estimativa.";

@ApiTags("goals")
@Controller("goals")
@RequiresFeature(PlanFeature.GOALS)
export class GoalsController {
  constructor(private readonly goals: GoalsService) {}

  @Get()
  @ApiOperation({ summary: "Metas com o progresso, pela data da meta", description: PROGRESS_NOTE })
  @ZodResponse({ type: GoalListDto })
  list(@CurrentUser() userId: string): Promise<GoalListResponse> {
    return this.goals.list(userId);
  }

  @Post()
  @ApiOperation({
    summary: "Cria uma meta, do zero ou a partir de uma simulação salva",
    description:
      "Com `simulationId`, nome, alvo nominal e data (hoje + prazo) vêm da simulação, e o que " +
      "for informado vale por cima. Posição de outra meta: 409.",
  })
  @ZodResponse({ status: 201, type: GoalDto })
  create(@CurrentUser() userId: string, @Body() body: CreateGoalDto): Promise<Goal> {
    return this.goals.create(userId, body);
  }

  @Get(":id")
  @ApiOperation({ summary: "Uma meta com o progresso", description: PROGRESS_NOTE })
  @ZodResponse({ type: GoalDto })
  get(@CurrentUser() userId: string, @Param() params: GoalIdParamDto): Promise<Goal> {
    return this.goals.get(userId, params.id);
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Altera a meta, o valor informado ou as posições vinculadas",
    description:
      "Mudar para `manual` tira as posições; mudar para `positions` apaga o valor informado.",
  })
  @ZodResponse({ type: GoalDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: GoalIdParamDto,
    @Body() body: UpdateGoalDto,
  ): Promise<Goal> {
    return this.goals.update(userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Apaga a meta (a simulação de origem continua)" })
  remove(@CurrentUser() userId: string, @Param() params: GoalIdParamDto): Promise<void> {
    return this.goals.remove(userId, params.id);
  }
}
