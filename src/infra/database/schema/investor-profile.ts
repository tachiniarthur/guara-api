import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, numeric, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAtOnly, ownerPolicies, userIdColumn } from "./_shared";

const pct = (name: string) => numeric(name, { precision: 5, scale: 2 }).notNull();

/**
 * Cada envio do questionário de perfil de investidor (histórico de suitability). Só recebe
 * inserções: refazer o questionário grava uma linha nova, e o perfil atual é a mais recente.
 * Guarda a versão do questionário e a alocação-alvo que valeram no momento do envio.
 */
export const investorProfileAssessments = pgTable(
  "investor_profile_assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    questionnaireVersion: text("questionnaire_version").notNull(),
    answers: jsonb("answers").$type<Record<string, string>>().notNull(),
    score: integer("score").notNull(),
    profile: text("profile").notNull(),
    targetFixedIncomePct: pct("target_fixed_income_pct"),
    targetEquitiesPct: pct("target_equities_pct"),
    targetRealEstatePct: pct("target_real_estate_pct"),
    targetAlternativesPct: pct("target_alternatives_pct"),
    ...createdAtOnly,
  },
  (t) => [
    index("investor_profile_assessments_user_id_created_at_idx").on(t.userId, t.createdAt.desc()),
    check(
      "investor_profile_assessments_profile_check",
      sql`${t.profile} in ('conservative', 'moderate', 'aggressive')`,
    ),
    check(
      "investor_profile_assessments_target_sum_check",
      sql`${t.targetFixedIncomePct} + ${t.targetEquitiesPct} + ${t.targetRealEstatePct} + ${t.targetAlternativesPct} = 100`,
    ),
    ...ownerPolicies("investor_profile_assessments", t.userId),
  ],
).enableRLS();

export type InvestorProfileAssessmentRow = typeof investorProfileAssessments.$inferSelect;
