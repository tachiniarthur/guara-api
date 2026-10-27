import { Body, Controller, Get, Param, Patch } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { WithoutPlan } from "@/common/plans";
import {
  type OnboardingResponse,
  onboardingResponseSchema,
  onboardingStepParamSchema,
  updateOnboardingStepRequestSchema,
} from "@/shared/schemas";
import { OnboardingService } from "./onboarding.service";

class OnboardingDto extends createZodDto(onboardingResponseSchema) {}
class OnboardingStepParamDto extends createZodDto(onboardingStepParamSchema) {}
class UpdateOnboardingStepDto extends createZodDto(updateOnboardingStepRequestSchema) {}

@ApiTags("onboarding")
@Controller("onboarding")
@WithoutPlan()
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get()
  @ApiOperation({ summary: "Estado das etapas do onboarding" })
  @ZodResponse({ type: OnboardingDto })
  getState(@CurrentUser() userId: string): Promise<OnboardingResponse> {
    return this.onboarding.getState(userId);
  }

  @Patch("steps/:step")
  @ApiOperation({
    summary: "Conclui ou pula uma etapa",
    description:
      "bank_connection só pode ser pulada por enquanto; investor_profile é concluída pelo " +
      "envio do questionário; etapa concluída não volta a ser pulada.",
  })
  @ZodResponse({ type: OnboardingDto })
  updateStep(
    @CurrentUser() userId: string,
    @Param() params: OnboardingStepParamDto,
    @Body() body: UpdateOnboardingStepDto,
  ): Promise<OnboardingResponse> {
    return this.onboarding.updateStep(userId, params.step, body);
  }
}
