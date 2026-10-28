import { Body, Controller, Get, HttpCode, Post, Put } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { WithoutPlan } from "@/common/plans";
import {
  type MyPlanResponse,
  type PlanListResponse,
  activatePlanRequestSchema,
  changeBillingPeriodRequestSchema,
  chooseAssistantsRequestSchema,
  myPlanResponseSchema,
  planListResponseSchema,
} from "@/shared/schemas";
import { PlansService } from "./plans.service";

class PlanListDto extends createZodDto(planListResponseSchema) {}
class MyPlanDto extends createZodDto(myPlanResponseSchema) {}
class ActivatePlanDto extends createZodDto(activatePlanRequestSchema) {}
class ChooseAssistantsDto extends createZodDto(chooseAssistantsRequestSchema) {}
class ChangeBillingPeriodDto extends createZodDto(changeBillingPeriodRequestSchema) {}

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

  @Post("me/plan")
  @HttpCode(200)
  @WithoutPlan()
  @ApiOperation({
    summary: "Ativa um plano sem pagamento (só no ambiente de teste)",
    description:
      "Com `ALLOW_PLAN_SELF_SERVICE=true` (ambiente de teste), ativa o plano escolhido na hora, sem vencimento. Sem a variável, como em produção, 403 `FORBIDDEN`: o plano vem da compra pela loja.",
  })
  @ZodResponse({ type: MyPlanDto })
  activate(@CurrentUser() userId: string, @Body() body: ActivatePlanDto): Promise<MyPlanResponse> {
    return this.plans.activate(userId, body.planId, body.billingPeriod);
  }

  @Put("me/plan/billing-period")
  @ApiOperation({
    summary: "Troca entre mensal e anual (só no ambiente de teste, por enquanto)",
    description:
      "Sem cobrança, vale na hora; com a loja, vale na próxima renovação (`pendingBillingPeriod`). Sem `ALLOW_PLAN_SELF_SERVICE`: 403 `FORBIDDEN`.",
  })
  @ZodResponse({ type: MyPlanDto })
  changeBillingPeriod(
    @CurrentUser() userId: string,
    @Body() body: ChangeBillingPeriodDto,
  ): Promise<MyPlanResponse> {
    return this.plans.changeBillingPeriod(userId, body.billingPeriod);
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
