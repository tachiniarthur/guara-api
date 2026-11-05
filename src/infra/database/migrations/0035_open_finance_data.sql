CREATE TABLE "card_bills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"provider_bill_id" text NOT NULL,
	"due_on" date NOT NULL,
	"total_cents" bigint NOT NULL,
	"minimum_payment_cents" bigint,
	"currency" text DEFAULT 'BRL' NOT NULL,
	"allows_installments" boolean,
	"finance_charges_cents" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_bills_account_provider_bill_key" UNIQUE("account_id","provider_bill_id"),
	CONSTRAINT "card_bills_currency_check" CHECK ("card_bills"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "card_bills_amounts_check" CHECK (("card_bills"."minimum_payment_cents" is null or "card_bills"."minimum_payment_cents" >= 0) and ("card_bills"."finance_charges_cents" is null or "card_bills"."finance_charges_cents" >= 0))
);
--> statement-breakpoint
ALTER TABLE "card_bills" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "provider_categories" (
	"provider" text NOT NULL,
	"provider_category_id" text NOT NULL,
	"parent_provider_category_id" text,
	"name" text NOT NULL,
	"category_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_categories_provider_provider_category_id_pk" PRIMARY KEY("provider","provider_category_id"),
	CONSTRAINT "provider_categories_provider_check" CHECK ("provider_categories"."provider" in ('malvo')),
	CONSTRAINT "provider_categories_id_check" CHECK ("provider_categories"."provider_category_id" ~ '^[0-9]{8}$' and ("provider_categories"."parent_provider_category_id" is null or "provider_categories"."parent_provider_category_id" ~ '^[0-9]{8}$'))
);
--> statement-breakpoint
ALTER TABLE "provider_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_accounts" DROP CONSTRAINT "bank_accounts_type_check";--> statement-breakpoint
ALTER TABLE "bank_connections" DROP CONSTRAINT "bank_connections_status_check";--> statement-breakpoint
ALTER TABLE "investment_movements" DROP CONSTRAINT "investment_movements_kind_check";--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "provider_subtype" text;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "available_credit_cents" bigint;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "minimum_payment_cents" bigint;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "bill_closes_on" date;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "bill_due_on" date;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "card_brand" text;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "card_level" text;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "overdraft_limit_cents" bigint;--> statement-breakpoint
ALTER TABLE "bank_connections" ADD COLUMN "provider_status" text;--> statement-breakpoint
ALTER TABLE "bank_connections" ADD COLUMN "provider_execution_status" text;--> statement-breakpoint
ALTER TABLE "bank_connections" ADD COLUMN "next_sync_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "status" text DEFAULT 'posted' NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "original_currency" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "original_amount_cents" bigint;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "installment_number" smallint;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "installment_total" smallint;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "purchase_total_cents" bigint;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "purchased_on" date;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "bill_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "merchant_mcc" integer;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "provider_category_id" text;--> statement-breakpoint
ALTER TABLE "investment_movements" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "market_value_cents" bigint;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "market_value_on" date;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "cost_cents" bigint;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "unit_price" numeric(28, 10);--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "rate_pct" numeric(12, 6);--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "rate_index" text;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "fixed_annual_rate_pct" numeric(12, 6);--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "issuer" text;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "issued_on" date;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "purchased_on" date;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "matures_on" date;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "provider_type" text;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "provider_subtype" text;--> statement-breakpoint
ALTER TABLE "card_bills" ADD CONSTRAINT "card_bills_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_bills" ADD CONSTRAINT "card_bills_account_id_bank_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_categories" ADD CONSTRAINT "provider_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_bills_user_id_due_on_idx" ON "card_bills" USING btree ("user_id","due_on");--> statement-breakpoint
CREATE INDEX "provider_categories_category_id_idx" ON "provider_categories" USING btree ("category_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_bill_id_card_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."card_bills"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_bill_id_idx" ON "transactions" USING btree ("bill_id");--> statement-breakpoint
ALTER TABLE "investment_movements" ADD CONSTRAINT "investment_movements_position_external_id_key" UNIQUE("position_id","external_id");--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_card_fields_check" CHECK ("bank_accounts"."type" = 'credit_card' or ("bank_accounts"."available_credit_cents" is null and "bank_accounts"."minimum_payment_cents" is null and "bank_accounts"."bill_closes_on" is null and "bank_accounts"."bill_due_on" is null and "bank_accounts"."card_brand" is null and "bank_accounts"."card_level" is null));--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_card_amounts_check" CHECK (("bank_accounts"."available_credit_cents" is null or "bank_accounts"."available_credit_cents" >= 0) and ("bank_accounts"."minimum_payment_cents" is null or "bank_accounts"."minimum_payment_cents" >= 0));--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_overdraft_check" CHECK ("bank_accounts"."overdraft_limit_cents" is null or ("bank_accounts"."type" <> 'credit_card' and "bank_accounts"."overdraft_limit_cents" >= 0));--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_type_check" CHECK ("bank_accounts"."type" in ('checking', 'savings', 'credit_card', 'loan', 'other'));--> statement-breakpoint
ALTER TABLE "bank_connections" ADD CONSTRAINT "bank_connections_status_check" CHECK ("bank_connections"."status" in ('syncing', 'pending_user', 'active', 'expiring', 'expired', 'revoked', 'error'));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_status_check" CHECK ("transactions"."status" in ('posted', 'pending'));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_original_amount_check" CHECK (("transactions"."original_currency" is null) = ("transactions"."original_amount_cents" is null) and ("transactions"."original_currency" is null or ("transactions"."original_currency" ~ '^[A-Z]{3}$' and "transactions"."original_amount_cents" > 0)));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_installments_check" CHECK (("transactions"."installment_number" is null) = ("transactions"."installment_total" is null) and ("transactions"."installment_total" is null or ("transactions"."installment_number" between 1 and "transactions"."installment_total")));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_purchase_total_check" CHECK ("transactions"."purchase_total_cents" is null or "transactions"."purchase_total_cents" > 0);--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_merchant_mcc_check" CHECK ("transactions"."merchant_mcc" between 0 and 9999);--> statement-breakpoint
ALTER TABLE "investment_movements" ADD CONSTRAINT "investment_movements_kind_check" CHECK ("investment_movements"."kind" in ('contribution', 'redemption', 'amortization', 'interest', 'tax', 'transfer'));--> statement-breakpoint
ALTER TABLE "investment_positions" ADD CONSTRAINT "investment_positions_market_value_check" CHECK (("investment_positions"."market_value_cents" is null) = ("investment_positions"."market_value_on" is null) and ("investment_positions"."market_value_cents" is null or "investment_positions"."market_value_cents" >= 0));--> statement-breakpoint
ALTER TABLE "investment_positions" ADD CONSTRAINT "investment_positions_cost_check" CHECK (("investment_positions"."cost_cents" is null or "investment_positions"."cost_cents" >= 0) and ("investment_positions"."unit_price" is null or "investment_positions"."unit_price" >= 0));--> statement-breakpoint
ALTER TABLE "investment_positions" ADD CONSTRAINT "investment_positions_rate_index_check" CHECK ("investment_positions"."rate_index" in ('cdi', 'selic', 'ipca', 'igpm', 'prefixed', 'other'));--> statement-breakpoint
CREATE POLICY "card_bills_select_own" ON "card_bills" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("card_bills"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "card_bills_insert_own" ON "card_bills" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("card_bills"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "card_bills_update_own" ON "card_bills" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("card_bills"."user_id" = (select auth.uid())) WITH CHECK ("card_bills"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "card_bills_delete_own" ON "card_bills" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("card_bills"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "card_bills_insert_parent_own" ON "card_bills" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK (exists (select 1 from public.bank_accounts p where p.id = "card_bills"."account_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "card_bills_update_parent_own" ON "card_bills" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK (exists (select 1 from public.bank_accounts p where p.id = "card_bills"."account_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "provider_categories_select_all" ON "provider_categories" AS PERMISSIVE FOR SELECT TO "guara_api" USING (true);--> statement-breakpoint
-- Escrito à mão (o drizzle-kit não gera): triggers de updated_at, permissões e as equivalências
-- de categoria conhecidas. Dados do Malvo conferidos na documentação (docs.malvo.io, 05/11/2026):
-- faturas de cartão, status pendente, moeda estrangeira, parcelas, contas de empréstimo, renda
-- fixa (taxa, emissor, vencimento) e movimentações de imposto, juros e amortização.
CREATE TRIGGER "card_bills_set_updated_at" BEFORE UPDATE ON "card_bills" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "provider_categories_set_updated_at" BEFORE UPDATE ON "provider_categories" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "card_bills" TO guara_api;--> statement-breakpoint
GRANT SELECT ON TABLE "provider_categories" TO guara_api;--> statement-breakpoint
-- Equivalências que a documentação do Malvo mostra. O worker completa o catálogo pelo
-- GET /categories; categoria sem equivalência usa a da raiz (XX000000) ou as palavras-chave.
INSERT INTO "provider_categories" ("provider", "provider_category_id", "parent_provider_category_id", "name", "category_id") VALUES
	('malvo', '01000000', NULL, 'Income', 'other_income'),
	('malvo', '01010000', '01000000', 'Salary/pro-labore', 'salary'),
	('malvo', '05000000', NULL, 'Transfers', 'transfers'),
	('malvo', '05080000', '05000000', 'Transfer - TED', 'transfers'),
	('malvo', '11010000', '11000000', 'Eating out', 'restaurants')
ON CONFLICT ("provider", "provider_category_id") DO NOTHING;
