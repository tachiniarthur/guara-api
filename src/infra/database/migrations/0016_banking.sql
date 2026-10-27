CREATE TABLE "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"provider_account_id" text NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"institution_name" text NOT NULL,
	"masked_number" text,
	"currency" text DEFAULT 'BRL' NOT NULL,
	"balance_cents" bigint,
	"credit_limit_cents" bigint,
	"balance_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_accounts_connection_provider_account_key" UNIQUE("connection_id","provider_account_id"),
	CONSTRAINT "bank_accounts_type_check" CHECK ("bank_accounts"."type" in ('checking', 'savings', 'credit_card')),
	CONSTRAINT "bank_accounts_credit_limit_check" CHECK ("bank_accounts"."credit_limit_cents" is null or ("bank_accounts"."type" = 'credit_card' and "bank_accounts"."credit_limit_cents" >= 0))
);
--> statement-breakpoint
ALTER TABLE "bank_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bank_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_item_id" text NOT NULL,
	"institution_name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"consent_expires_at" timestamp with time zone,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_connections_provider_item_key" UNIQUE("provider","provider_item_id"),
	CONSTRAINT "bank_connections_provider_check" CHECK ("bank_connections"."provider" in ('malvo', 'dev_seed')),
	CONSTRAINT "bank_connections_status_check" CHECK ("bank_connections"."status" in ('active', 'expiring', 'expired', 'revoked', 'error'))
);
--> statement-breakpoint
ALTER TABLE "bank_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"provider_transaction_id" text NOT NULL,
	"occurred_on" date NOT NULL,
	"occurred_at" timestamp with time zone,
	"amount_cents" bigint NOT NULL,
	"direction" text NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"merchant_name" text,
	"merchant_key" text,
	"category_id" text,
	"category_source" text,
	"provider_category" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_account_provider_transaction_key" UNIQUE("account_id","provider_transaction_id"),
	CONSTRAINT "transactions_amount_check" CHECK ("transactions"."amount_cents" > 0),
	CONSTRAINT "transactions_direction_check" CHECK ("transactions"."direction" in ('debit', 'credit')),
	CONSTRAINT "transactions_kind_check" CHECK ("transactions"."kind" in ('purchase', 'transfer_own', 'card_bill_payment', 'refund', 'fee', 'income', 'other')),
	CONSTRAINT "transactions_category_source_check" CHECK ("transactions"."category_source" in ('rule', 'provider', 'keyword', 'manual')),
	CONSTRAINT "transactions_category_pair_check" CHECK (("transactions"."category_id" is null) = ("transactions"."category_source" is null))
);
--> statement-breakpoint
ALTER TABLE "transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_connection_id_bank_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."bank_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_connections" ADD CONSTRAINT "bank_connections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_bank_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_accounts_user_id_idx" ON "bank_accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "bank_connections_user_id_idx" ON "bank_connections" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "transactions_user_id_occurred_on_idx" ON "transactions" USING btree ("user_id","occurred_on" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "transactions_user_id_category_id_occurred_on_idx" ON "transactions" USING btree ("user_id","category_id","occurred_on");--> statement-breakpoint
CREATE INDEX "transactions_user_id_merchant_key_idx" ON "transactions" USING btree ("user_id","merchant_key");--> statement-breakpoint
CREATE INDEX "transactions_account_id_idx" ON "transactions" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "transactions_category_id_idx" ON "transactions" USING btree ("category_id");--> statement-breakpoint
CREATE POLICY "bank_accounts_select_own" ON "bank_accounts" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("bank_accounts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "bank_accounts_insert_own" ON "bank_accounts" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("bank_accounts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "bank_accounts_update_own" ON "bank_accounts" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("bank_accounts"."user_id" = (select auth.uid())) WITH CHECK ("bank_accounts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "bank_accounts_delete_own" ON "bank_accounts" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("bank_accounts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "bank_accounts_insert_parent_own" ON "bank_accounts" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK (exists (select 1 from public.bank_connections p where p.id = "bank_accounts"."connection_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "bank_accounts_update_parent_own" ON "bank_accounts" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK (exists (select 1 from public.bank_connections p where p.id = "bank_accounts"."connection_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "bank_connections_select_own" ON "bank_connections" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("bank_connections"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "bank_connections_insert_own" ON "bank_connections" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("bank_connections"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "bank_connections_update_own" ON "bank_connections" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("bank_connections"."user_id" = (select auth.uid())) WITH CHECK ("bank_connections"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "bank_connections_delete_own" ON "bank_connections" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("bank_connections"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "transactions_select_own" ON "transactions" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "transactions_insert_own" ON "transactions" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "transactions_update_own" ON "transactions" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("transactions"."user_id" = (select auth.uid())) WITH CHECK ("transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "transactions_delete_own" ON "transactions" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "transactions_insert_parent_own" ON "transactions" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK (exists (select 1 from public.bank_accounts p where p.id = "transactions"."account_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "transactions_update_parent_own" ON "transactions" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK (exists (select 1 from public.bank_accounts p where p.id = "transactions"."account_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
-- Escrito à mão: triggers de updated_at e permissões. O sync (worker, conexão de serviço) grava
-- conexões, contas e lançamentos; pela API o usuário edita os próprios (categoria do lançamento,
-- revogar conexão), sempre com RLS.
CREATE TRIGGER "bank_connections_set_updated_at" BEFORE UPDATE ON "bank_connections" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "bank_accounts_set_updated_at" BEFORE UPDATE ON "bank_accounts" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "transactions_set_updated_at" BEFORE UPDATE ON "transactions" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "bank_connections", "bank_accounts", "transactions" TO guara_api;
