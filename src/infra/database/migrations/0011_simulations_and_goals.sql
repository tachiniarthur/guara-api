CREATE TABLE "goal_positions" (
	"goal_id" uuid NOT NULL,
	"position_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_positions_goal_id_position_id_pk" PRIMARY KEY("goal_id","position_id"),
	CONSTRAINT "goal_positions_position_id_key" UNIQUE("position_id")
);
--> statement-breakpoint
ALTER TABLE "goal_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"target_cents" bigint NOT NULL,
	"target_date" date NOT NULL,
	"simulation_id" uuid,
	"progress_source" text DEFAULT 'manual' NOT NULL,
	"current_amount_cents" bigint,
	"current_amount_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goals_target_check" CHECK ("goals"."target_cents" > 0),
	CONSTRAINT "goals_progress_source_check" CHECK ("goals"."progress_source" in ('manual', 'positions')),
	CONSTRAINT "goals_current_amount_check" CHECK ("goals"."current_amount_cents" >= 0),
	CONSTRAINT "goals_current_amount_date_check" CHECK (("goals"."current_amount_cents" is null) = ("goals"."current_amount_date" is null))
);
--> statement-breakpoint
ALTER TABLE "goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "simulations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"input" jsonb NOT NULL,
	"assumptions" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "simulations_kind_check" CHECK ("simulations"."kind" in ('retirement', 'goal', 'spending_cut'))
);
--> statement-breakpoint
ALTER TABLE "simulations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "goal_positions" ADD CONSTRAINT "goal_positions_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_positions" ADD CONSTRAINT "goal_positions_position_id_investment_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."investment_positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_positions" ADD CONSTRAINT "goal_positions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_simulation_id_simulations_id_fk" FOREIGN KEY ("simulation_id") REFERENCES "public"."simulations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulations" ADD CONSTRAINT "simulations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goal_positions_user_id_idx" ON "goal_positions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "goals_user_id_target_date_idx" ON "goals" USING btree ("user_id","target_date");--> statement-breakpoint
CREATE INDEX "goals_simulation_id_idx" ON "goals" USING btree ("simulation_id");--> statement-breakpoint
CREATE INDEX "simulations_user_id_created_at_idx" ON "simulations" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE POLICY "goal_positions_select_own" ON "goal_positions" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("goal_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "goal_positions_insert_own" ON "goal_positions" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("goal_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "goal_positions_update_own" ON "goal_positions" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("goal_positions"."user_id" = (select auth.uid())) WITH CHECK ("goal_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "goal_positions_delete_own" ON "goal_positions" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("goal_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "goal_positions_insert_goal_own" ON "goal_positions" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK (exists (select 1 from public.goals p where p.id = "goal_positions"."goal_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "goal_positions_update_goal_own" ON "goal_positions" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK (exists (select 1 from public.goals p where p.id = "goal_positions"."goal_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "goal_positions_insert_position_own" ON "goal_positions" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK (exists (select 1 from public.investment_positions p where p.id = "goal_positions"."position_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "goal_positions_update_position_own" ON "goal_positions" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK (exists (select 1 from public.investment_positions p where p.id = "goal_positions"."position_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "goals_select_own" ON "goals" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("goals"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "goals_insert_own" ON "goals" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("goals"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "goals_update_own" ON "goals" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("goals"."user_id" = (select auth.uid())) WITH CHECK ("goals"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "goals_delete_own" ON "goals" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("goals"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "goals_insert_parent_own" ON "goals" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK ("goals"."simulation_id" is null or exists (select 1 from public.simulations p where p.id = "goals"."simulation_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "goals_update_parent_own" ON "goals" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK ("goals"."simulation_id" is null or exists (select 1 from public.simulations p where p.id = "goals"."simulation_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "simulations_select_own" ON "simulations" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("simulations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "simulations_insert_own" ON "simulations" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("simulations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "simulations_update_own" ON "simulations" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("simulations"."user_id" = (select auth.uid())) WITH CHECK ("simulations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "simulations_delete_own" ON "simulations" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("simulations"."user_id" = (select auth.uid()));--> statement-breakpoint
-- Escrito à mão. goal_positions é só de inserção e remoção (sem updated_at, em UPDATED_AT_EXEMPT).
CREATE TRIGGER "simulations_set_updated_at" BEFORE UPDATE ON "simulations" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "goals_set_updated_at" BEFORE UPDATE ON "goals" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "simulations", "goals" TO guara_api;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON TABLE "goal_positions" TO guara_api;
