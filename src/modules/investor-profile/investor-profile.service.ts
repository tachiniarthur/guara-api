import { Injectable } from "@nestjs/common";
import { Database, type Tx } from "@/infra/database";
import { OnboardingService } from "@/modules/onboarding/onboarding.service";
import {
  INVESTOR_QUESTIONNAIRE,
  type InvestorProfileKind,
  scoreQuestionnaire,
} from "@/shared/investor-profile";
import { ASSET_CLASSES, ASSET_CLASS_LABELS, type AllocationByClass } from "@/shared/portfolio";
import type {
  CurrentInvestorProfileResponse,
  InvestorProfile,
  QuestionnaireResponse,
  SubmitInvestorProfileRequest,
} from "@/shared/schemas";
import { type AssessmentRow, InvestorProfileRepository } from "./investor-profile.repository";

/** Perfil atual com a alocação-alvo, para outros módulos (ex.: carteira). */
export interface CurrentProfileTarget {
  profile: InvestorProfileKind;
  targetAllocation: AllocationByClass;
}

/** Perfil de investidor (suitability). Único export do módulo. */
@Injectable()
export class InvestorProfileService {
  constructor(
    private readonly database: Database,
    private readonly repository: InvestorProfileRepository,
    private readonly onboarding: OnboardingService,
  ) {}

  /** Questionário atual, sem os pontos das opções. */
  getQuestionnaire(): QuestionnaireResponse {
    const q = INVESTOR_QUESTIONNAIRE;
    return {
      version: q.version,
      provisional: q.provisional,
      questions: q.questions.map((question) => ({
        id: question.id,
        label: question.label,
        options: question.options.map((option) => ({ id: option.id, label: option.label })),
      })),
      profiles: q.scoreRanges.map(({ profile }) => ({
        profile,
        label: q.profiles[profile].label,
        description: q.profiles[profile].description,
        targetAllocation: toAllocationItems(q.targetAllocations[profile]),
      })),
    };
  }

  /**
   * Responde (ou refaz) o questionário: grava um envio novo no histórico e conclui a etapa do
   * onboarding, na mesma transação.
   */
  submit(userId: string, input: SubmitInvestorProfileRequest): Promise<InvestorProfile> {
    const result = scoreQuestionnaire(input.answers);
    return this.database.withUser(userId, async (tx) => {
      const row = await this.repository.insert(tx, {
        userId,
        questionnaireVersion: input.questionnaireVersion,
        answers: input.answers,
        score: result.score,
        profile: result.profile,
        targetFixedIncomePct: result.targetAllocation.fixed_income,
        targetEquitiesPct: result.targetAllocation.equities,
        targetRealEstatePct: result.targetAllocation.real_estate,
        targetAlternativesPct: result.targetAllocation.alternatives,
      });
      await this.onboarding.completeStep(tx, userId, "investor_profile");
      return toProfile(row);
    });
  }

  getCurrent(userId: string): Promise<CurrentInvestorProfileResponse> {
    return this.database.withUser(userId, async (tx) => {
      const row = await this.repository.findLatest(tx, userId);
      return { profile: row ? toProfile(row) : null };
    });
  }

  /** Alocação-alvo do perfil atual, na transação de quem chama. `null` se nunca respondeu. */
  async getCurrentTarget(tx: Tx, userId: string): Promise<CurrentProfileTarget | null> {
    const row = await this.repository.findLatest(tx, userId);
    return row
      ? { profile: row.profile as InvestorProfileKind, targetAllocation: allocationOf(row) }
      : null;
  }
}

function allocationOf(row: AssessmentRow): AllocationByClass {
  return {
    fixed_income: row.targetFixedIncomePct,
    equities: row.targetEquitiesPct,
    real_estate: row.targetRealEstatePct,
    alternatives: row.targetAlternativesPct,
  };
}

function toAllocationItems(allocation: AllocationByClass): InvestorProfile["targetAllocation"] {
  return ASSET_CLASSES.map((assetClass) => ({
    assetClass,
    label: ASSET_CLASS_LABELS[assetClass],
    targetPct: allocation[assetClass],
  }));
}

function toProfile(row: AssessmentRow): InvestorProfile {
  const profile = row.profile as InvestorProfileKind;
  return {
    id: row.id,
    profile,
    label: INVESTOR_QUESTIONNAIRE.profiles[profile].label,
    score: row.score,
    questionnaireVersion: row.questionnaireVersion,
    targetAllocation: toAllocationItems(allocationOf(row)),
    answers: row.answers,
    createdAt: row.createdAt.toISOString(),
  };
}
