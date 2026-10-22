CREATE TABLE "reference_rates" (
	"series" text PRIMARY KEY NOT NULL,
	"value_pct" numeric(12, 6) NOT NULL,
	"reference_date" date NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reference_rates_series_check" CHECK ("reference_rates"."series" in ('cdi', 'selic_target', 'ipca_12m'))
);
--> statement-breakpoint
ALTER TABLE "reference_rates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "reference_rates_select_all" ON "reference_rates" AS PERMISSIVE FOR SELECT TO "guara_api" USING (true);--> statement-breakpoint
-- Escrito à mão. Tabela global: a API (guara_api) só lê; quem escreve é o worker, pela conexão
-- de serviço.
CREATE TRIGGER "reference_rates_set_updated_at" BEFORE UPDATE ON "reference_rates" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT ON TABLE "reference_rates" TO guara_api;
