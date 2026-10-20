CREATE TABLE "asset_catalog" (
	"symbol" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"long_name" text,
	"asset_type" text NOT NULL,
	"sector" text,
	"logo_url" text,
	"currency" text DEFAULT 'BRL' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_synced_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_catalog_asset_type_check" CHECK ("asset_catalog"."asset_type" in ('stock', 'unit', 'fii', 'etf', 'bdr', 'fund', 'index', 'crypto'))
);
--> statement-breakpoint
ALTER TABLE "asset_catalog" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "asset_catalog_asset_type_idx" ON "asset_catalog" USING btree ("asset_type");--> statement-breakpoint
CREATE POLICY "asset_catalog_select_all" ON "asset_catalog" AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------
-- Escrito à mão (o drizzle-kit não gera): trigger de updated_at e permissões.
-- asset_catalog é global: authenticated só lê (policy select_all); quem escreve é o worker, pela
-- conexão de serviço. O Supabase dá tudo a anon e authenticated por padrão, daí os REVOKE.
-- ---------------------------------------------------------------------------------------------
CREATE TRIGGER "asset_catalog_set_updated_at" BEFORE UPDATE ON "asset_catalog" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
REVOKE ALL ON TABLE "asset_catalog" FROM authenticated, anon;--> statement-breakpoint
GRANT SELECT ON TABLE "asset_catalog" TO authenticated;
