ALTER TABLE "price_alerts" ADD COLUMN "mic_code" text;--> statement-breakpoint
ALTER TABLE "price_alerts" ADD COLUMN "currency" text DEFAULT 'BRL' NOT NULL;--> statement-breakpoint
CREATE INDEX "price_alerts_active_listing_idx" ON "price_alerts" USING btree ("symbol","mic_code") WHERE "price_alerts"."status" = 'active' and "price_alerts"."mic_code" is not null;--> statement-breakpoint
ALTER TABLE "price_alerts" ADD CONSTRAINT "price_alerts_currency_check" CHECK ("price_alerts"."currency" ~ '^[A-Z]{3}$');--> statement-breakpoint
ALTER TABLE "price_alerts" ADD CONSTRAINT "price_alerts_mic_code_check" CHECK ("price_alerts"."mic_code" is null or "price_alerts"."mic_code" ~ '^[A-Z0-9]{4}$');