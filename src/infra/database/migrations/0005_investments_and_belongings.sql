CREATE TABLE "belongings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"value_cents" bigint NOT NULL,
	"value_date" date NOT NULL,
	"value_source" text NOT NULL,
	"debt_cents" bigint,
	"fipe_vehicle_type" text,
	"fipe_code" text,
	"fipe_year_code" text,
	"fipe_reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "belongings_kind_check" CHECK ("belongings"."kind" in ('real_estate', 'vehicle')),
	CONSTRAINT "belongings_value_source_check" CHECK ("belongings"."value_source" in ('manual', 'fipe')),
	CONSTRAINT "belongings_value_check" CHECK ("belongings"."value_cents" >= 0),
	CONSTRAINT "belongings_debt_check" CHECK ("belongings"."debt_cents" >= 0),
	CONSTRAINT "belongings_fipe_check" CHECK (("belongings"."value_source" = 'fipe') = ("belongings"."fipe_code" is not null and "belongings"."fipe_year_code" is not null and "belongings"."fipe_vehicle_type" is not null)),
	CONSTRAINT "belongings_fipe_kind_check" CHECK ("belongings"."value_source" = 'manual' or "belongings"."kind" = 'vehicle'),
	CONSTRAINT "belongings_fipe_vehicle_type_check" CHECK ("belongings"."fipe_vehicle_type" in ('cars', 'motorcycles', 'trucks'))
);
--> statement-breakpoint
ALTER TABLE "belongings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "investment_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"position_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"quantity" numeric(28, 8),
	"occurred_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_movements_kind_check" CHECK ("investment_movements"."kind" in ('contribution', 'redemption')),
	CONSTRAINT "investment_movements_amount_check" CHECK ("investment_movements"."amount_cents" > 0),
	CONSTRAINT "investment_movements_quantity_check" CHECK ("investment_movements"."quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE "investment_movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "investment_positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"asset_class" text NOT NULL,
	"instrument_type" text NOT NULL,
	"name" text NOT NULL,
	"symbol" text,
	"risk" text NOT NULL,
	"quantity" numeric(28, 8) NOT NULL,
	"average_price_cents" bigint NOT NULL,
	"manual_value_cents" bigint,
	"manual_value_date" date,
	"country" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"external_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_positions_user_id_source_external_id_key" UNIQUE("user_id","source","external_id"),
	CONSTRAINT "investment_positions_asset_class_check" CHECK ("investment_positions"."asset_class" in ('fixed_income', 'equities', 'real_estate', 'alternatives')),
	CONSTRAINT "investment_positions_instrument_type_check" CHECK ("investment_positions"."instrument_type" in ('stock', 'unit', 'fii', 'etf', 'bdr', 'crypto', 'fund', 'cdb', 'lci_lca', 'treasury', 'debenture', 'savings', 'pension', 'other')),
	CONSTRAINT "investment_positions_risk_check" CHECK ("investment_positions"."risk" in ('low', 'medium', 'high')),
	CONSTRAINT "investment_positions_source_check" CHECK ("investment_positions"."source" in ('manual', 'malvo')),
	CONSTRAINT "investment_positions_external_id_check" CHECK (("investment_positions"."source" = 'manual') = ("investment_positions"."external_id" is null)),
	CONSTRAINT "investment_positions_quantity_check" CHECK ("investment_positions"."quantity" >= 0),
	CONSTRAINT "investment_positions_average_price_check" CHECK ("investment_positions"."average_price_cents" >= 0),
	CONSTRAINT "investment_positions_manual_value_check" CHECK (("investment_positions"."manual_value_cents" is null) = ("investment_positions"."manual_value_date" is null) and ("investment_positions"."manual_value_cents" is null or "investment_positions"."manual_value_cents" >= 0)),
	CONSTRAINT "investment_positions_country_check" CHECK ("investment_positions"."country" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
ALTER TABLE "investment_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "portfolio_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"snapshot_date" date NOT NULL,
	"invested_value_cents" bigint NOT NULL,
	"cost_cents" bigint NOT NULL,
	"unvalued_positions" integer NOT NULL,
	"belongings_net_cents" bigint NOT NULL,
	"total_cents" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portfolio_snapshots_user_id_snapshot_date_key" UNIQUE("user_id","snapshot_date")
);
--> statement-breakpoint
ALTER TABLE "portfolio_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "belongings" ADD CONSTRAINT "belongings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_movements" ADD CONSTRAINT "investment_movements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_movements" ADD CONSTRAINT "investment_movements_position_id_investment_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."investment_positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD CONSTRAINT "investment_positions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_snapshots" ADD CONSTRAINT "portfolio_snapshots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "belongings_user_id_idx" ON "belongings" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "investment_movements_user_id_occurred_on_idx" ON "investment_movements" USING btree ("user_id","occurred_on");--> statement-breakpoint
CREATE INDEX "investment_movements_position_id_idx" ON "investment_movements" USING btree ("position_id");--> statement-breakpoint
CREATE INDEX "investment_positions_user_id_idx" ON "investment_positions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "investment_positions_symbol_idx" ON "investment_positions" USING btree ("symbol") WHERE "investment_positions"."symbol" is not null;--> statement-breakpoint
CREATE POLICY "belongings_select_own" ON "belongings" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("belongings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "belongings_insert_own" ON "belongings" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("belongings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "belongings_update_own" ON "belongings" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("belongings"."user_id" = (select auth.uid())) WITH CHECK ("belongings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "belongings_delete_own" ON "belongings" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("belongings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investment_movements_select_own" ON "investment_movements" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("investment_movements"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investment_movements_insert_own" ON "investment_movements" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("investment_movements"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investment_movements_update_own" ON "investment_movements" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("investment_movements"."user_id" = (select auth.uid())) WITH CHECK ("investment_movements"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investment_movements_delete_own" ON "investment_movements" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("investment_movements"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investment_positions_select_own" ON "investment_positions" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("investment_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investment_positions_insert_own" ON "investment_positions" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("investment_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investment_positions_update_own" ON "investment_positions" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("investment_positions"."user_id" = (select auth.uid())) WITH CHECK ("investment_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "investment_positions_delete_own" ON "investment_positions" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("investment_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "portfolio_snapshots_select_own" ON "portfolio_snapshots" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("portfolio_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "portfolio_snapshots_insert_own" ON "portfolio_snapshots" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("portfolio_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "portfolio_snapshots_update_own" ON "portfolio_snapshots" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("portfolio_snapshots"."user_id" = (select auth.uid())) WITH CHECK ("portfolio_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "portfolio_snapshots_delete_own" ON "portfolio_snapshots" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("portfolio_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------
-- Escrito à mão (o drizzle-kit não gera): triggers de updated_at e permissões.
-- investment_movements é evento (só inserção); portfolio_snapshots é escrita só pelo worker.
-- ---------------------------------------------------------------------------------------------
CREATE TRIGGER "investment_positions_set_updated_at" BEFORE UPDATE ON "investment_positions" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "belongings_set_updated_at" BEFORE UPDATE ON "belongings" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
REVOKE ALL ON TABLE "investment_positions", "investment_movements", "portfolio_snapshots", "belongings" FROM authenticated, anon;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "investment_positions", "belongings" TO authenticated;--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "investment_movements" TO authenticated;--> statement-breakpoint
GRANT SELECT ON TABLE "portfolio_snapshots" TO authenticated;
