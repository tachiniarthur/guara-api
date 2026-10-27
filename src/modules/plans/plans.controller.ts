import { Body, Controller, Get, Put } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { WithoutPlan } from "@/common/plans";
import {
  type MyPlanResponse,
  type PlanListResponse,
  chooseAssistantsRequestSchema,
  myPlanResponseSchema,
  planListResponseSchema,
} from "@/shared/schemas";
import { PlansService } from "./plans.service";

class PlanListDto extends createZodDto(planListResponseSchema) {}
class MyPlanDto extends createZodDto(myPlanResponseSchema) {}
class ChooseAssistantsDto extends createZodDto(chooseAssistantsRequestSchema) {}

@ApiTags("plans")
@Controller()
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get("plans")
  @WithoutPlan()
  @ApiOperation({ summary: "Planos que podem ser assinados, com preço e limites" })
  @ZodResponse({ type: PlanListDto })
  list(): PlanListResponse {
    return this.plans.list();
  }

  @Get("me/plan")
  @WithoutPlan()
  @ApiOperation({
    summary: "Plano do usuário, uso do mês e assistentes escolhidos",
    description: "Sem plano em vigor, tudo vem null: o app mostra a tela de planos.",
  })
  @ZodResponse({ type: MyPlanDto })
  mine(@CurrentUser() userId: string): Promise<MyPlanResponse> {
    return this.plans.mine(userId);
  }

  @Put("me/plan/assistants")
  @ApiOperation({
    summary: "Escolhe os assistentes especializados",
    description:
      "A escolha inteira, na ordem de preferência; a Capivara atende sempre e não entra. Mais do que o plano permite: 403 `PLAN_LIMIT_REACHED` (`assistants`).",
  })
  @ZodResponse({ type: MyPlanDto })
  chooseAssistants(
    @CurrentUser() userId: string,
    @Body() body: ChooseAssistantsDto,
  ): Promise<MyPlanResponse> {
    return this.plans.chooseAssistants(userId, body.assistants);
  }
}
