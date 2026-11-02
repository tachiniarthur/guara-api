ALTER TABLE "profiles" ADD COLUMN "cpf_encrypted" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "cpf_hash" text;--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_cpf_hash_key" ON "profiles" USING btree ("cpf_hash");--> statement-breakpoint
-- CPF: guardado cifrado (cpf_encrypted) e com um índice cego (cpf_hash, HMAC). A API não lê o
-- profiles de outro usuário (RLS), então duas funções `security definer`, bem restritas, cobrem
-- os dois usos que precisam olhar todas as contas:
--   - cpf_registered: se o CPF (pelo hash) já tem conta, para o cadastro avisar antes do código;
--   - login_email_by_cpf: o e-mail da conta dona do CPF, para entrar com CPF e senha. Só a API
--     chama e nunca devolve o e-mail ao app: ela mesma faz o login e devolve a sessão.
-- search_path vazio (todo nome qualificado) e execução só para guara_api.
CREATE OR REPLACE FUNCTION public.cpf_registered(p_cpf_hash text) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
	SELECT EXISTS (SELECT 1 FROM public.profiles WHERE cpf_hash = p_cpf_hash);
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.login_email_by_cpf(p_cpf_hash text) RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
	SELECT lower(u.email)
	FROM public.profiles p
	JOIN auth.users u ON u.id = p.user_id
	WHERE p.cpf_hash = p_cpf_hash
		AND u.deleted_at IS NULL
		AND u.email IS NOT NULL;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.cpf_registered(text) FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.login_email_by_cpf(text) FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.cpf_registered(text) TO guara_api;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.login_email_by_cpf(text) TO guara_api;
