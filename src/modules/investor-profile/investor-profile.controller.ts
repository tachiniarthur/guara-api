import { Body, Controller, Get, HttpCode, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { DailyUserLimit } from "@/common/http";
import {
  type CurrentInvestorProfileResponse,
  type InvestorProfile,
  type InvestorProfilePreview,
  type QuestionnaireResponse,
  currentInvestorProfileResponseSchema,
  investorProfilePreviewSchema,
  investorProfileSchema,
  previewInvestorProfileRequestSchema,
  questionnaireResponseSchema,
  submitInvestorProfileRequestSchema,
} from "@/shared/schemas";
import { InvestorProfileService } from "./investor-profile.service";

class QuestionnaireDto extends createZodDto(questionnaireResponseSchema) {}
class SubmitInvestorProfileDto extends createZodDto(submitInvestorProfileRequestSchema) {}
class InvestorProfileDto extends createZodDto(investorProfileSchema) {}
class CurrentInvestorProfileDto extends createZodDto(currentInvestorProfileResponseSchema) {}
class PreviewInvestorProfileDto extends createZodDto(previewInvestorProfileRequestSchema) {}
class InvestorProfilePreviewDto extends createZodDto(investorProfilePreviewSchema) {}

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

  @Post("preview")
  @HttpCode(200)
  @ApiOperation({
    summary: "Perfil que as respostas indicam, sem gravar",
    description: "Para mostrar o resultado antes de salvar (refazer o perfil, onboarding).",
  })
  @ZodResponse({ status: 200, type: InvestorProfilePreviewDto })
  preview(@Body() body: PreviewInvestorProfileDto): InvestorProfilePreview {
    return this.investorProfile.preview(body.answers);
  }

  @Post()
  @DailyUserLimit("investor-profile", 30)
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
