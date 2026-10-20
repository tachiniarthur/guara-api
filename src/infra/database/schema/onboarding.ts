import { sql } from "drizzle-orm";
import { check, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { ownerPolicies, timestamps, userIdColumn } from "./_shared";

/**
 * Estado de cada etapa do onboarding. Uma linha por (usuário, etapa); etapa sem linha está
 * pendente. As etapas e os status válidos ficam em `shared/schemas/onboarding.schema.ts`.
 */
export const onboardingSteps = pgTable(
  "onboarding_steps",
  {
    userId: userIdColumn(),
    step: text("step").notNull(),
    status: text("status").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ name: "onboarding_steps_pkey", columns: [t.userId, t.step] }),
    check(
      "onboarding_steps_step_check",
      sql`${t.step} in ('bank_connection', 'investor_profile', 'assistants_and_channels')`,
    ),
    check("onboarding_steps_status_check", sql`${t.status} in ('completed', 'skipped')`),
    ...ownerPolicies("onboarding_steps", t.userId),
  ],
).enableRLS();

export type OnboardingStepRow = typeof onboardingSteps.$inferSelect;
