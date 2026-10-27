CREATE TABLE "plan_assistants" (
	"user_id" uuid NOT NULL,
	"assistant" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_assistants_pkey" PRIMARY KEY("user_id","assistant"),
	CONSTRAINT "plan_assistants_assistant_check" CHECK ("plan_assistants"."assistant" in ('pacu', 'caramelo', 'onca', 'tamandua', 'quero-quero'))
);
--> statement-breakpoint
ALTER TABLE "plan_assistants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plan_subscriptions" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"plan_id" text NOT NULL,
	"status" text NOT NULL,
	"source" text NOT NULL,
	"current_period_end" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_subscriptions_plan_check" CHECK ("plan_subscriptions"."plan_id" in ('basic', 'plus', 'pro', 'private')),
	CONSTRAINT "plan_subscriptions_status_check" CHECK ("plan_subscriptions"."status" in ('active', 'canceled')),
	CONSTRAINT "plan_subscriptions_source_check" CHECK ("plan_subscriptions"."source" in ('app_store', 'google_play', 'manual', 'dev')),
	CONSTRAINT "plan_subscriptions_period_check" CHECK ("plan_subscriptions"."current_period_end" is not null or ("plan_subscriptions"."status" = 'active' and "plan_subscriptions"."source" in ('manual', 'dev')))
);
--> statement-breakpoint
ALTER TABLE "plan_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plan_usage" (
	"user_id" uuid NOT NULL,
	"month" date NOT NULL,
	"counter" text NOT NULL,
	"used" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_usage_pkey" PRIMARY KEY("user_id","month","counter"),
	CONSTRAINT "plan_usage_counter_check" CHECK ("plan_usage"."counter" in ('ai_questions', 'simulation_runs')),
	CONSTRAINT "plan_usage_used_check" CHECK ("plan_usage"."used" >= 0),
	CONSTRAINT "plan_usage_month_check" CHECK (extract(day from "plan_usage"."month") = 1)
);
--> statement-breakpoint
ALTER TABLE "plan_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plan_assistants" ADD CONSTRAINT "plan_assistants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_subscriptions" ADD CONSTRAINT "plan_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_usage" ADD CONSTRAINT "plan_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "plan_assistants_select_own" ON "plan_assistants" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("plan_assistants"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_assistants_insert_own" ON "plan_assistants" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("plan_assistants"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_assistants_update_own" ON "plan_assistants" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("plan_assistants"."user_id" = (select auth.uid())) WITH CHECK ("plan_assistants"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_assistants_delete_own" ON "plan_assistants" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("plan_assistants"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_subscriptions_select_own" ON "plan_subscriptions" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("plan_subscriptions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_subscriptions_insert_own" ON "plan_subscriptions" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("plan_subscriptions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_subscriptions_update_own" ON "plan_subscriptions" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("plan_subscriptions"."user_id" = (select auth.uid())) WITH CHECK ("plan_subscriptions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_subscriptions_delete_own" ON "plan_subscriptions" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("plan_subscriptions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_usage_select_own" ON "plan_usage" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("plan_usage"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_usage_insert_own" ON "plan_usage" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("plan_usage"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_usage_update_own" ON "plan_usage" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("plan_usage"."user_id" = (select auth.uid())) WITH CHECK ("plan_usage"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "plan_usage_delete_own" ON "plan_usage" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("plan_usage"."user_id" = (select auth.uid()));--> statement-breakpoint
-- Escrito à mão: triggers de updated_at e permissões. A assinatura é gravada pelo back-end com a
-- conexão de serviço (seed de dev hoje; o pagamento depois): o papel da API só lê. A escolha
-- dos assistentes é só inserção e exclusão; os contadores, inserção e incremento.
CREATE TRIGGER "plan_subscriptions_set_updated_at" BEFORE UPDATE ON "plan_subscriptions" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "plan_usage_set_updated_at" BEFORE UPDATE ON "plan_usage" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT ON TABLE "plan_subscriptions" TO guara_api;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON TABLE "plan_assistants" TO guara_api;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON TABLE "plan_usage" TO guara_api;
