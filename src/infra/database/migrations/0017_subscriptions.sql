CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"merchant_key" text NOT NULL,
	"name" text NOT NULL,
	"custom_name" text,
	"category_id" text,
	"account_id" uuid,
	"period" text NOT NULL,
	"average_amount_cents" bigint NOT NULL,
	"last_amount_cents" bigint NOT NULL,
	"last_charge_on" date,
	"next_charge_on" date,
	"previous_amount_cents" bigint,
	"price_changed_on" date,
	"status" text DEFAULT 'active' NOT NULL,
	"source" text NOT NULL,
	"confirmed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscriptions_user_merchant_key" UNIQUE("user_id","merchant_key"),
	CONSTRAINT "subscriptions_period_check" CHECK ("subscriptions"."period" in ('monthly', 'yearly')),
	CONSTRAINT "subscriptions_status_check" CHECK ("subscriptions"."status" in ('active', 'ignored', 'stopped')),
	CONSTRAINT "subscriptions_source_check" CHECK ("subscriptions"."source" in ('detected', 'manual')),
	CONSTRAINT "subscriptions_amount_check" CHECK ("subscriptions"."average_amount_cents" > 0 and "subscriptions"."last_amount_cents" > 0),
	CONSTRAINT "subscriptions_price_change_check" CHECK (("subscriptions"."previous_amount_cents" is null) = ("subscriptions"."price_changed_on" is null)),
	CONSTRAINT "subscriptions_name_check" CHECK (char_length("subscriptions"."name") between 1 and 80 and ("subscriptions"."custom_name" is null or char_length("subscriptions"."custom_name") between 1 and 80))
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_account_id_bank_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscriptions_user_id_status_idx" ON "subscriptions" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "subscriptions_category_id_idx" ON "subscriptions" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "subscriptions_account_id_idx" ON "subscriptions" USING btree ("account_id");--> statement-breakpoint
CREATE POLICY "subscriptions_select_own" ON "subscriptions" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("subscriptions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "subscriptions_insert_own" ON "subscriptions" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("subscriptions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "subscriptions_update_own" ON "subscriptions" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("subscriptions"."user_id" = (select auth.uid())) WITH CHECK ("subscriptions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "subscriptions_delete_own" ON "subscriptions" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("subscriptions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "subscriptions_insert_parent_own" ON "subscriptions" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK ("subscriptions"."account_id" is null or exists (select 1 from public.bank_accounts p where p.id = "subscriptions"."account_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "subscriptions_update_parent_own" ON "subscriptions" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK ("subscriptions"."account_id" is null or exists (select 1 from public.bank_accounts p where p.id = "subscriptions"."account_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
-- Escrito à mão: trigger de updated_at e permissões. A detecção roda no worker; pela API o
-- usuário cadastra, renomeia, confirma, ignora e apaga as manuais (RLS).
CREATE TRIGGER "subscriptions_set_updated_at" BEFORE UPDATE ON "subscriptions" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "subscriptions" TO guara_api;
