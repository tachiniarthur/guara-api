import { Body, Controller, Get, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type CurrentInvestorProfileResponse,
  type InvestorProfile,
  type QuestionnaireResponse,
  currentInvestorProfileResponseSchema,
  investorProfileSchema,
  questionnaireResponseSchema,
  submitInvestorProfileRequestSchema,
} from "@/shared/schemas";
import { InvestorProfileService } from "./investor-profile.service";

class QuestionnaireDto extends createZodDto(questionnaireResponseSchema) {}
class SubmitInvestorProfileDto extends createZodDto(submitInvestorProfileRequestSchema) {}
class InvestorProfileDto extends createZodDto(investorProfileSchema) {}
class CurrentInvestorProfileDto extends createZodDto(currentInvestorProfileResponseSchema) {}

@ApiTags("investor-profile")
@Controller("investor-profile")
export class InvestorProfileController {
  constructor(private readonly investorProfile: InvestorProfileService) {}

  @Get("questionnaire")
  @ApiOperation({ summary: "Questionário de perfil de investidor (versão atual, provisória)" })
  @ZodResponse({ type: QuestionnaireDto })
  getQuestionnaire(): QuestionnaireResponse {
    return this.investorProfile.getQuestionnaire();
  }

  @Get()
  @ApiOperation({ summary: "Perfil de investidor atual (null se nunca respondeu)" })
  @ZodResponse({ type: CurrentInvestorProfileDto })
  getCurrent(@CurrentUser() userId: string): Promise<CurrentInvestorProfileResponse> {
    return this.investorProfile.getCurrent(userId);
  }

  @Post()
  @ApiOperation({
    summary: "Responde ou refaz o questionário",
    description: "Cada envio vira um registro novo; o perfil atual é o mais recente.",
  })
  @ZodResponse({ status: 201, type: InvestorProfileDto })
  submit(
    @CurrentUser() userId: string,
    @Body() body: SubmitInvestorProfileDto,
  ): Promise<InvestorProfile> {
    return this.investorProfile.submit(userId, body);
  }
}
