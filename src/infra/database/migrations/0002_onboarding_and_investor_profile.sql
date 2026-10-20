CREATE TABLE "investor_profile_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"questionnaire_version" text NOT NULL,
	"answers" jsonb NOT NULL,
	"score" integer NOT NULL,
	"profile" text NOT NULL,
	"target_fixed_income_pct" numeric(5, 2) NOT NULL,
	"target_equities_pct" numeric(5, 2) NOT NULL,
	"target_real_estate_pct" numeric(5, 2) NOT NULL,
	"target_alternatives_pct" numeric(5, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investor_profile_assessments_profile_check" CHECK ("investor_profile_assessments"."profile" in ('conservative', 'moderate', 'aggressive')),
	CONSTRAINT "investor_profile_assessments_target_sum_check" CHECK ("investor_profile_assessments"."target_fixed_income_pct" + "investor_profile_assessments"."target_equities_pct" + "investor_profile_assessments"."target_real_estate_pct" + "investor_profile_assessments"."target_alternatives_pct" = 100)
);
--> statement-breakpoint
ALTER TABLE "investor_profile_assessments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "onboarding_steps" (
	"user_id" uuid NOT NULL,
	"step" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "onboarding_steps_pkey" PRIMARY KEY("user_id","step"),
	CONSTRAINT "onboarding_steps_step_check" CHECK ("onboarding_steps"."step" in ('bank_connection', 'investor_profile', 'assistants_and_channels')),
	CONSTRAINT "onboarding_steps_status_check" CHECK ("onboarding_steps"."status" in ('completed', 'skipped'))
);
--> statement-breakpoint
ALTER TABLE "onboarding_steps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investor_profile_assessments" ADD CONSTRAINT "investor_profile_assessments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_steps" ADD CONSTRAINT "onboarding_steps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "investor_profile_assessments_user_id_created_at_idx" ON "investor_profile_assessments" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE POLICY "investor_profile_assessments_select_own" ON "investor_profile_assessments" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("investor_profile_assessments"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investor_profile_assessments_insert_own" ON "investor_profile_assessments" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("investor_profile_assessments"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investor_profile_assessments_update_own" ON "investor_profile_assessments" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("investor_profile_assessments"."user_id" = (select auth.uid())) WITH CHECK ("investor_profile_assessments"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investor_profile_assessments_delete_own" ON "investor_profile_assessments" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("investor_profile_assessments"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "onboarding_steps_select_own" ON "onboarding_steps" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("onboarding_steps"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "onboarding_steps_insert_own" ON "onboarding_steps" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("onboarding_steps"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "onboarding_steps_update_own" ON "onboarding_steps" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("onboarding_steps"."user_id" = (select auth.uid())) WITH CHECK ("onboarding_steps"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "onboarding_steps_delete_own" ON "onboarding_steps" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("onboarding_steps"."user_id" = (select auth.uid()));--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------
-- Escrito à mão (o drizzle-kit não gera): trigger de updated_at e permissões.
-- ---------------------------------------------------------------------------------------------
CREATE TRIGGER "onboarding_steps_set_updated_at" BEFORE UPDATE ON "onboarding_steps" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "onboarding_steps" TO authenticated;--> statement-breakpoint
-- investor_profile_assessments só recebe inserções (sem updated_at nem trigger; está em
-- UPDATED_AT_EXEMPT no teste de schema): authenticated lê e insere, nunca altera nem apaga.
GRANT SELECT, INSERT ON TABLE "investor_profile_assessments" TO authenticated;--> statement-breakpoint
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE "onboarding_steps", "investor_profile_assessments" FROM authenticated;--> statement-breakpoint
REVOKE UPDATE, DELETE ON TABLE "investor_profile_assessments" FROM authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "onboarding_steps", "investor_profile_assessments" FROM anon;
