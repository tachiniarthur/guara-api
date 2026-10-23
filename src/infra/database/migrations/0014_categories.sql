CREATE TABLE "categories" (
	"id" text PRIMARY KEY NOT NULL,
	"parent_id" text,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"sort_order" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_id_check" CHECK ("categories"."id" ~ '^[a-z][a-z_]*$'),
	CONSTRAINT "categories_kind_check" CHECK ("categories"."kind" in ('expense', 'income', 'transfer')),
	CONSTRAINT "categories_parent_check" CHECK ("categories"."parent_id" is null or "categories"."parent_id" <> "categories"."id")
);
--> statement-breakpoint
ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categories_parent_id_idx" ON "categories" USING btree ("parent_id");--> statement-breakpoint
CREATE POLICY "categories_select_all" ON "categories" AS PERMISSIVE FOR SELECT TO "guara_api" USING (true);--> statement-breakpoint
-- Escrito à mão. Tabela global: a API (guara_api) só lê; a lista muda por migração.
CREATE TRIGGER "categories_set_updated_at" BEFORE UPDATE ON "categories" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT ON TABLE "categories" TO guara_api;--> statement-breakpoint
-- Lista inicial (PROVISÓRIA): a mesma dos apps (mobile e web). Subcategorias depois das categorias,
-- por causa da FK de parent_id.
INSERT INTO "categories" ("id", "parent_id", "name", "kind", "sort_order") VALUES
  ('housing', NULL, 'Moradia', 'expense', 1),
  ('bills', NULL, 'Contas da casa', 'expense', 2),
  ('food', NULL, 'Alimentação', 'expense', 3),
  ('transport', NULL, 'Transporte', 'expense', 4),
  ('health', NULL, 'Saúde', 'expense', 5),
  ('education', NULL, 'Educação', 'expense', 6),
  ('leisure', NULL, 'Lazer', 'expense', 7),
  ('shopping', NULL, 'Compras', 'expense', 8),
  ('electronics', NULL, 'Eletrônicos', 'expense', 9),
  ('home', NULL, 'Casa', 'expense', 10),
  ('subscriptions', NULL, 'Assinaturas', 'expense', 11),
  ('travel', NULL, 'Viagens', 'expense', 12),
  ('pets', NULL, 'Pets', 'expense', 13),
  ('personal_care', NULL, 'Cuidados pessoais', 'expense', 14),
  ('taxes', NULL, 'Impostos e taxas', 'expense', 15),
  ('other', NULL, 'Outros', 'expense', 16),
  ('transfers', NULL, 'Transferências', 'transfer', 17),
  ('investments', NULL, 'Investimentos', 'transfer', 18),
  ('salary', NULL, 'Salário', 'income', 19),
  ('other_income', NULL, 'Entrada', 'income', 20);--> statement-breakpoint
INSERT INTO "categories" ("id", "parent_id", "name", "kind", "sort_order") VALUES
  ('restaurants', 'food', 'Restaurantes e delivery', 'expense', 1),
  ('groceries', 'food', 'Mercado', 'expense', 2),
  ('bakery', 'food', 'Padaria e café', 'expense', 3);
