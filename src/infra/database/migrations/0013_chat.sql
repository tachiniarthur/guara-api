CREATE TABLE "ai_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"conversation_id" uuid,
	"message_id" uuid,
	"assistant" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cache_creation_input_tokens" integer NOT NULL,
	"cache_read_input_tokens" integer NOT NULL,
	"estimated" boolean DEFAULT false NOT NULL,
	"cost_usd" numeric(14, 8),
	"day" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" text NOT NULL,
	"assistant" text,
	"called_by" text,
	"blocks" jsonb NOT NULL,
	"content_text" text NOT NULL,
	"status" text NOT NULL,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('portuguese', "chat_messages"."content_text")) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_messages_role_check" CHECK ("chat_messages"."role" in ('user', 'assistant')),
	CONSTRAINT "chat_messages_status_check" CHECK ("chat_messages"."status" in ('complete', 'interrupted', 'truncated', 'limit_reached', 'refused', 'unavailable', 'error'))
);
--> statement-breakpoint
ALTER TABLE "chat_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_message_id_chat_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."chat_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_user_id_day_idx" ON "ai_usage" USING btree ("user_id","day");--> statement-breakpoint
CREATE INDEX "ai_usage_conversation_id_idx" ON "ai_usage" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "ai_usage_message_id_idx" ON "ai_usage" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "chat_messages_conversation_id_created_at_idx" ON "chat_messages" USING btree ("conversation_id","created_at","id");--> statement-breakpoint
CREATE INDEX "chat_messages_search_idx" ON "chat_messages" USING gin ("search");--> statement-breakpoint
CREATE INDEX "conversations_user_id_last_message_at_idx" ON "conversations" USING btree ("user_id","last_message_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE POLICY "ai_usage_select_own" ON "ai_usage" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("ai_usage"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "ai_usage_insert_own" ON "ai_usage" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("ai_usage"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "ai_usage_update_own" ON "ai_usage" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("ai_usage"."user_id" = (select auth.uid())) WITH CHECK ("ai_usage"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "ai_usage_delete_own" ON "ai_usage" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("ai_usage"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "ai_usage_insert_conversation_own" ON "ai_usage" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK ("ai_usage"."conversation_id" is null or exists (select 1 from public.conversations p where p.id = "ai_usage"."conversation_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "ai_usage_update_conversation_own" ON "ai_usage" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK ("ai_usage"."conversation_id" is null or exists (select 1 from public.conversations p where p.id = "ai_usage"."conversation_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "ai_usage_insert_message_own" ON "ai_usage" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK ("ai_usage"."message_id" is null or exists (select 1 from public.chat_messages p where p.id = "ai_usage"."message_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "ai_usage_update_message_own" ON "ai_usage" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK ("ai_usage"."message_id" is null or exists (select 1 from public.chat_messages p where p.id = "ai_usage"."message_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "chat_messages_select_own" ON "chat_messages" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("chat_messages"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "chat_messages_insert_own" ON "chat_messages" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("chat_messages"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "chat_messages_update_own" ON "chat_messages" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("chat_messages"."user_id" = (select auth.uid())) WITH CHECK ("chat_messages"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "chat_messages_delete_own" ON "chat_messages" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("chat_messages"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "chat_messages_insert_parent_own" ON "chat_messages" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK (exists (select 1 from public.conversations p where p.id = "chat_messages"."conversation_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "chat_messages_update_parent_own" ON "chat_messages" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK (exists (select 1 from public.conversations p where p.id = "chat_messages"."conversation_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "conversations_select_own" ON "conversations" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("conversations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "conversations_insert_own" ON "conversations" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("conversations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "conversations_update_own" ON "conversations" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("conversations"."user_id" = (select auth.uid())) WITH CHECK ("conversations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "conversations_delete_own" ON "conversations" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("conversations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE TRIGGER "conversations_set_updated_at" BEFORE UPDATE ON "conversations" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "conversations" TO guara_api;--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "chat_messages", "ai_usage" TO guara_api;
