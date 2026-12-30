import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { WithoutPlan } from "@/common/plans";
import { type PlansScreenResponse, plansScreenResponseSchema } from "@/shared/schemas";
import { PlansScreenService } from "./plans-screen.service";

class PlansScreenDto extends createZodDto(plansScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens/plans")
@WithoutPlan()
export class PlansScreenController {
  constructor(private readonly plansScreen: PlansScreenService) {}

  @Get()
  @ApiOperation({ summary: "Planos à venda, comparação, uso do mês e cobrança" })
  @ZodResponse({ type: PlansScreenDto })
  getPlans(@CurrentUser() userId: string): Promise<PlansScreenResponse> {
    return this.plansScreen.getPlans(userId);
  }
}
