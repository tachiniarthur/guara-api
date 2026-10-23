# Plano aprovado (resumo) e ajustes pedidos

1. **Perfil e conta**: aparelhos, preferências, onboarding, perfil de investidor. ✅
2. **Mercado (Brapi)** ✅: client real, `asset_catalog` global, cache por pregão, busca, cotação,
   histórico, página do ativo (mín./máx. do ano, rentabilidade, volatilidade, Sharpe, CDI,
   balanço, dividendos, eventos), CDI pela Brapi ou SGS do BCB, job `refresh-quotes`.
   **Ajuste:** registrar aqui quais recursos da Brapi exigem plano pago. ✅
3. **Notificações**: inbox, `notify()`, job `send-notification` (Expo e Resend reais),
   idempotência, remoção de token inválido, textos pt-BR num lugar só. ✅
4. **Investimentos (manual) e bens**: posições com `source`/`external_id`, prévia, resumo,
   evolução × CDI, listas, alocação × alvo, exposição por país, `snapshot-portfolio`, imóveis e
   veículos (FIPE; **parar para a escolha da API**).
   **Ajuste:** aporte e resgate são uma rota de movimentação (valor e data) que atualiza
   quantidade e preço médio e grava o evento; o PATCH da posição é correção e não gera evento.
   Aporte do ano = soma dos eventos de aporte. Proventos = `null`.
5. **Alertas de preço**: compra/venda, preço atual e distância, checagem após
   `refresh-quotes`, disparo transacional + `notify()`, limite por `PlanFeature.PRICE_ALERTS`.
   **Ajuste:** criar alerta com a condição já satisfeita é `VALIDATION_ERROR` com mensagem clara
   em pt-BR; sem cotação disponível no momento, aceita normalmente.
6. **Simulador e metas**: três modos em funções puras no `shared/`, premissas com padrões das
   taxas atuais, salvar simulação, metas com vínculo opcional. ✅
7. **Chat e assistentes**: conversas, SSE, blocos `jsonb`, Capivara + Pacu, Caramelo e Onça
   (Tamanduá e Quero-quero registrados, indisponíveis), tools por módulo, prompt caching,
   `ai_usage`, `PlanFeature.AI_ASSISTANT`, client falso nos testes.

Decisões aprovadas no plano: token de push pertence a uma conta só (função `security definer`
restrita); tabela global sem escrita para `authenticated` (com regra no teste de schema);
"conectar bancos" só pulável por enquanto.
