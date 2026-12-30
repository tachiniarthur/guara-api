import { Body, Controller, Get, HttpCode, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type InvestorProfileResultResponse,
  type InvestorQuestionnaireScreenResponse,
  investorProfileResultRequestSchema,
  investorProfileResultResponseSchema,
  investorQuestionnaireScreenResponseSchema,
} from "@/shared/schemas";
import { InvestorProfileScreenService } from "./investor-profile-screen.service";

class QuestionnaireScreenDto extends createZodDto(investorQuestionnaireScreenResponseSchema) {}
class ProfileResultRequestDto extends createZodDto(investorProfileResultRequestSchema) {}
class ProfileResultDto extends createZodDto(investorProfileResultResponseSchema) {}

@ApiTags("screens")
@Controller("screens/investor-profile")
export class InvestorProfileScreenController {
  constructor(private readonly investorProfileScreen: InvestorProfileScreenService) {}

  @Get()
  @ApiOperation({ summary: "Perguntas do perfil de investidor e o perfil que vale hoje" })
  @ZodResponse({ type: QuestionnaireScreenDto })
  getQuestionnaire(@CurrentUser() userId: string): Promise<InvestorQuestionnaireScreenResponse> {
    return this.investorProfileScreen.getQuestionnaire(userId);
  }

  @Post("result")
  @HttpCode(200)
  @ApiOperation({
    summary: "Resultado das respostas, sem gravar",
    description: "O perfil indicado, as carteiras-alvo e a comparação entre os perfis.",
  })
  @ZodResponse({ status: 200, type: ProfileResultDto })
  getResult(
    @CurrentUser() userId: string,
    @Body() body: ProfileResultRequestDto,
  ): Promise<InvestorProfileResultResponse> {
    return this.investorProfileScreen.getResult(userId, body.answers);
  }
}
