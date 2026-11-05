-- O Guará não usa mais a tabela FIPE (decisão de 05/11/2026): o valor dos bens, imóvel ou veículo,
-- é sempre o que a pessoa informa. Saem a origem do valor e as colunas da FIPE (tabela vazia).
ALTER TABLE "belongings" DROP CONSTRAINT "belongings_value_source_check";--> statement-breakpoint
ALTER TABLE "belongings" DROP CONSTRAINT "belongings_fipe_check";--> statement-breakpoint
ALTER TABLE "belongings" DROP CONSTRAINT "belongings_fipe_kind_check";--> statement-breakpoint
ALTER TABLE "belongings" DROP CONSTRAINT "belongings_fipe_vehicle_type_check";--> statement-breakpoint
ALTER TABLE "belongings" DROP COLUMN "value_source";--> statement-breakpoint
ALTER TABLE "belongings" DROP COLUMN "fipe_vehicle_type";--> statement-breakpoint
ALTER TABLE "belongings" DROP COLUMN "fipe_code";--> statement-breakpoint
ALTER TABLE "belongings" DROP COLUMN "fipe_year_code";--> statement-breakpoint
ALTER TABLE "belongings" DROP COLUMN "fipe_reference";