import { eq } from "drizzle-orm";
import { schema } from "@/infra/database";
import { INVESTOR_QUESTIONNAIRE, scoreQuestionnaire } from "@/shared/investor-profile";
import type { Seeder } from "./seeder";

const { investorProfileAssessments } = schema;

/** Perfil de investidor (moderado), só se o usuário ainda não respondeu o questionário. */
export const InvestorProfileSeeder: Seeder = {
  name: "InvestorProfileSeeder",
  async run({ db, userId, persona, data: { portfolio }, log }) {
    if (persona && persona.portfolio === null)
      return log("a persona ainda não respondeu o questionário");
    const [current] = await db
      .select({ id: investorProfileAssessments.id })
      .from(investorProfileAssessments)
      .where(eq(investorProfileAssessments.userId, userId))
      .limit(1);
    if (current) return log("o usuário já tinha perfil de investidor");
    const result = scoreQuestionnaire(portfolio.investorProfileAnswers);
    await db.insert(investorProfileAssessments).values({
      userId,
      questionnaireVersion: INVESTOR_QUESTIONNAIRE.version,
      answers: portfolio.investorProfileAnswers,
      score: result.score,
      profile: result.profile,
      targetFixedIncomePct: result.targetAllocation.fixed_income,
      targetEquitiesPct: result.targetAllocation.equities,
      targetRealEstatePct: result.targetAllocation.real_estate,
      targetAlternativesPct: result.targetAllocation.alternatives,
    });
    log(`perfil ${result.profile}`);
  },
};
