CREATE TABLE "budget_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"budget_id" uuid NOT NULL,
	"month" date NOT NULL,
	"band" smallint NOT NULL,
	"notification_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_notices_budget_month_band_key" UNIQUE("budget_id","month","band"),
	CONSTRAINT "budget_notices_band_check" CHECK ("budget_notices"."band" in (80, 100)),
	CONSTRAINT "budget_notices_month_check" CHECK (extract(day from "budget_notices"."month") = 1)
);
--> statement-breakpoint
ALTER TABLE "budget_notices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"category_id" text,
	"limit_cents" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budgets_user_category_key" UNIQUE NULLS NOT DISTINCT("user_id","category_id"),
	CONSTRAINT "budgets_limit_check" CHECK ("budgets"."limit_cents" > 0)
);
--> statement-breakpoint
ALTER TABLE "budgets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_check";--> statement-breakpoint
ALTER TABLE "budget_notices" ADD CONSTRAINT "budget_notices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_notices" ADD CONSTRAINT "budget_notices_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_notices" ADD CONSTRAINT "budget_notices_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_notices_user_id_month_idx" ON "budget_notices" USING btree ("user_id","month");--> statement-breakpoint
CREATE INDEX "budget_notices_notification_id_idx" ON "budget_notices" USING btree ("notification_id");--> statement-breakpoint
CREATE INDEX "budgets_category_id_idx" ON "budgets" USING btree ("category_id");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check" CHECK ("notifications"."type" in ('price_alert_triggered', 'test', 'budget_threshold_reached', 'budget_exceeded'));--> statement-breakpoint
CREATE POLICY "budget_notices_select_own" ON "budget_notices" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("budget_notices"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "budget_notices_insert_own" ON "budget_notices" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("budget_notices"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "budget_notices_update_own" ON "budget_notices" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("budget_notices"."user_id" = (select auth.uid())) WITH CHECK ("budget_notices"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "budget_notices_delete_own" ON "budget_notices" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("budget_notices"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "budget_notices_insert_parent_own" ON "budget_notices" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK (exists (select 1 from public.budgets p where p.id = "budget_notices"."budget_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "budget_notices_update_parent_own" ON "budget_notices" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK (exists (select 1 from public.budgets p where p.id = "budget_notices"."budget_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "budgets_select_own" ON "budgets" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("budgets"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "budgets_insert_own" ON "budgets" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("budgets"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "budgets_update_own" ON "budgets" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("budgets"."user_id" = (select auth.uid())) WITH CHECK ("budgets"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "budgets_delete_own" ON "budgets" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("budgets"."user_id" = (select auth.uid()));--> statement-breakpoint
-- Escrito à mão: trigger de updated_at e permissões. Tetos: a API cria, edita e apaga os do
-- usuário. budget_notices é só de inserção e quem grava é o worker; a API só lê.
CREATE TRIGGER "budgets_set_updated_at" BEFORE UPDATE ON "budgets" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "budgets" TO guara_api;--> statement-breakpoint
GRANT SELECT ON TABLE "budget_notices" TO guara_api;
