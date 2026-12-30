import { Injectable } from "@nestjs/common";
import { InvestorProfileService } from "@/modules/investor-profile/investor-profile.service";
import type {
  InvestorProfileResultResponse,
  InvestorQuestionnaireScreenResponse,
} from "@/shared/schemas";
import { toProfileResult, toQuestionnaireScreen } from "./investor-profile-screen.mapper";

/** Questionário de perfil de investidor: as perguntas e o resultado antes de salvar. */
@Injectable()
export class InvestorProfileScreenService {
  constructor(private readonly investorProfile: InvestorProfileService) {}

  async getQuestionnaire(userId: string): Promise<InvestorQuestionnaireScreenResponse> {
    const { profile } = await this.investorProfile.getCurrent(userId);
    return toQuestionnaireScreen(this.investorProfile.getQuestionnaire(), profile);
  }

  async getResult(
    userId: string,
    answers: Record<string, string>,
  ): Promise<InvestorProfileResultResponse> {
    const { profile: current } = await this.investorProfile.getCurrent(userId);
    return toProfileResult({
      questionnaire: this.investorProfile.getQuestionnaire(),
      answers,
      suggested: this.investorProfile.preview(answers),
      current,
    });
  }
}
