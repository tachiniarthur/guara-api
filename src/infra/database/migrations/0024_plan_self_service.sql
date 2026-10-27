-- Escrito à mão: o papel da API passa a gravar a própria assinatura (as policies de dono da
-- 0023 já prendem a linha ao auth.uid()). Hoje só a rota de teste `POST /v1/me/plan` grava,
-- e só com ALLOW_PLAN_SELF_SERVICE=true; o pagamento pela loja vai gravar pelo mesmo caminho.
GRANT INSERT, UPDATE ON TABLE "plan_subscriptions" TO guara_api;
