-- Um token do Expo Push pertence a uma conta só: quem troca de conta no mesmo aparelho não pode
-- continuar recebendo os avisos da conta anterior. O RLS não deixa o usuário ver as linhas de
-- outra conta, então a limpeza é feita por esta função `security definer`, bem restrita:
--   - não recebe user_id: usa o auth.uid() da sessão (withUser) e recusa sessão sem usuário;
--   - apaga só as linhas de OUTRAS contas com exatamente este token (igualdade, sem padrão);
--   - search_path vazio (todo nome qualificado) e execução só para authenticated.
CREATE OR REPLACE FUNCTION public.claim_push_token(p_expo_push_token text) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
	v_user_id uuid := auth.uid();
	v_released integer;
BEGIN
	IF v_user_id IS NULL THEN
		RAISE EXCEPTION 'claim_push_token exige um usuário autenticado' USING ERRCODE = '42501';
	END IF;
	DELETE FROM public.user_devices
	WHERE expo_push_token = p_expo_push_token
		AND user_id <> v_user_id;
	GET DIAGNOSTICS v_released = ROW_COUNT;
	RETURN v_released;
END;
$$;--> statement-breakpoint
-- Os privilégios padrão do Supabase dão EXECUTE a PUBLIC/anon em funções novas do public.
REVOKE ALL ON FUNCTION public.claim_push_token(text) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.claim_push_token(text) TO authenticated;
