CREATE TABLE "category_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"category_id" text NOT NULL,
	"match_type" text NOT NULL,
	"pattern" text NOT NULL,
	"account_id" uuid,
	"min_amount_cents" bigint,
	"max_amount_cents" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_rules_user_match_key" UNIQUE NULLS NOT DISTINCT("user_id","match_type","pattern","account_id"),
	CONSTRAINT "category_rules_match_type_check" CHECK ("category_rules"."match_type" in ('merchant', 'description')),
	CONSTRAINT "category_rules_pattern_check" CHECK (char_length("category_rules"."pattern") between 2 and 120),
	CONSTRAINT "category_rules_amount_check" CHECK (("category_rules"."min_amount_cents" is null or "category_rules"."min_amount_cents" >= 0) and ("category_rules"."max_amount_cents" is null or "category_rules"."max_amount_cents" >= 0) and ("category_rules"."min_amount_cents" is null or "category_rules"."max_amount_cents" is null or "category_rules"."min_amount_cents" <= "category_rules"."max_amount_cents"))
);
--> statement-breakpoint
ALTER TABLE "category_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "category_rules_user_id_idx" ON "category_rules" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "category_rules_category_id_idx" ON "category_rules" USING btree ("category_id");--> statement-breakpoint
CREATE POLICY "category_rules_select_own" ON "category_rules" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("category_rules"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "category_rules_insert_own" ON "category_rules" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("category_rules"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "category_rules_update_own" ON "category_rules" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("category_rules"."user_id" = (select auth.uid())) WITH CHECK ("category_rules"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "category_rules_delete_own" ON "category_rules" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("category_rules"."user_id" = (select auth.uid()));--> statement-breakpoint
-- Escrito à mão: trigger de updated_at e permissões. A API cria, edita e apaga as regras do
-- próprio usuário (RLS).
CREATE TRIGGER "category_rules_set_updated_at" BEFORE UPDATE ON "category_rules" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "category_rules" TO guara_api;
