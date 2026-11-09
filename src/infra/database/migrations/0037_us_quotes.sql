CREATE TABLE "asset_price_cache" (
	"symbol" text NOT NULL,
	"mic_code" text NOT NULL,
	"currency" text NOT NULL,
	"price" numeric(28, 10),
	"previous_close" numeric(28, 10),
	"change_pct" numeric(12, 2),
	"as_of" timestamp with time zone,
	"source" text NOT NULL,
	"delayed" boolean NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_price_cache_pkey" PRIMARY KEY("symbol","mic_code"),
	CONSTRAINT "asset_price_cache_source_check" CHECK ("asset_price_cache"."source" in ('twelve_data')),
	CONSTRAINT "asset_price_cache_price_check" CHECK ("asset_price_cache"."price" > 0),
	CONSTRAINT "asset_price_cache_currency_check" CHECK ("asset_price_cache"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "asset_price_cache" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "foreign_assets" (
	"symbol" text NOT NULL,
	"mic_code" text NOT NULL,
	"name" text NOT NULL,
	"instrument_type" text NOT NULL,
	"currency" text NOT NULL,
	"exchange" text,
	"last_synced_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "foreign_assets_pkey" PRIMARY KEY("symbol","mic_code"),
	CONSTRAINT "foreign_assets_instrument_type_check" CHECK ("foreign_assets"."instrument_type" in ('stock', 'etf')),
	CONSTRAINT "foreign_assets_mic_code_check" CHECK ("foreign_assets"."mic_code" ~ '^[A-Z0-9]{4}$'),
	CONSTRAINT "foreign_assets_currency_check" CHECK ("foreign_assets"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "foreign_assets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fx_rates" (
	"pair" text NOT NULL,
	"rate_date" date NOT NULL,
	"kind" text NOT NULL,
	"rate" numeric(18, 8) NOT NULL,
	"quoted_at" timestamp with time zone,
	"source" text NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fx_rates_pkey" PRIMARY KEY("pair","rate_date","kind"),
	CONSTRAINT "fx_rates_pair_check" CHECK ("fx_rates"."pair" ~ '^[A-Z]{3}-[A-Z]{3}$'),
	CONSTRAINT "fx_rates_kind_check" CHECK ("fx_rates"."kind" in ('close', 'spot')),
	CONSTRAINT "fx_rates_source_check" CHECK ("fx_rates"."source" in ('brapi')),
	CONSTRAINT "fx_rates_rate_check" CHECK ("fx_rates"."rate" > 0)
);
--> statement-breakpoint
ALTER TABLE "fx_rates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "provider_credit_usage" (
	"provider" text NOT NULL,
	"period" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"credits" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_credit_usage_pkey" PRIMARY KEY("provider","period","period_start"),
	CONSTRAINT "provider_credit_usage_period_check" CHECK ("provider_credit_usage"."period" in ('minute', 'day')),
	CONSTRAINT "provider_credit_usage_credits_check" CHECK ("provider_credit_usage"."credits" >= 0)
);
--> statement-breakpoint
ALTER TABLE "provider_credit_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "mic_code" text;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "currency" text DEFAULT 'BRL' NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_positions" ADD COLUMN "original_average_price" numeric(28, 10);--> statement-breakpoint
ALTER TABLE "investment_positions" ADD CONSTRAINT "investment_positions_currency_check" CHECK ("investment_positions"."currency" ~ '^[A-Z]{3}$');--> statement-breakpoint
ALTER TABLE "investment_positions" ADD CONSTRAINT "investment_positions_foreign_check" CHECK (("investment_positions"."mic_code" is null) = ("investment_positions"."original_average_price" is null) and ("investment_positions"."original_average_price" is null or "investment_positions"."original_average_price" >= 0) and ("investment_positions"."mic_code" is null or "investment_positions"."mic_code" ~ '^[A-Z0-9]{4}$'));--> statement-breakpoint
CREATE POLICY "asset_price_cache_select_all" ON "asset_price_cache" AS PERMISSIVE FOR SELECT TO "guara_api" USING (true);--> statement-breakpoint
CREATE POLICY "foreign_assets_select_all" ON "foreign_assets" AS PERMISSIVE FOR SELECT TO "guara_api" USING (true);--> statement-breakpoint
CREATE POLICY "fx_rates_select_all" ON "fx_rates" AS PERMISSIVE FOR SELECT TO "guara_api" USING (true);--> statement-breakpoint
CREATE POLICY "provider_credit_usage_select_all" ON "provider_credit_usage" AS PERMISSIVE FOR SELECT TO "guara_api" USING (true);--> statement-breakpoint
-- Escrito à mão. Tabelas globais: a API (guara_api) só lê; quem escreve é a conexão de serviço
-- (API e worker), como no catálogo de ativos.
CREATE TRIGGER "asset_price_cache_set_updated_at" BEFORE UPDATE ON "asset_price_cache" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "foreign_assets_set_updated_at" BEFORE UPDATE ON "foreign_assets" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "fx_rates_set_updated_at" BEFORE UPDATE ON "fx_rates" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "provider_credit_usage_set_updated_at" BEFORE UPDATE ON "provider_credit_usage" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT ON TABLE "asset_price_cache" TO guara_api;--> statement-breakpoint
GRANT SELECT ON TABLE "foreign_assets" TO guara_api;--> statement-breakpoint
GRANT SELECT ON TABLE "fx_rates" TO guara_api;--> statement-breakpoint
GRANT SELECT ON TABLE "provider_credit_usage" TO guara_api;
