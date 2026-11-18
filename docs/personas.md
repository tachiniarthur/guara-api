# Personas: usuários fictícios para ver o app de vários ângulos

`pnpm db:seed:personas` (veja o [`README.md`](../README.md), "Personas") cria os usuários abaixo.
Tudo é inventado: nomes, e-mails, valores e estabelecimentos. As datas acompanham o dia em que o
seed roda; o resto sai igual a cada execução (semente fixa por persona).

- **Entrada:** e-mail `@guara.test` e a senha `guara-dev-123` (a mesma para todas).
- **Limites do plano respeitados:** tetos, alertas, metas e conexões cabem no que o plano libera. O
  que o plano esconde (histórico além dos meses liberados) existe no banco, para ver o bloqueio.
- **Perfis:** `src/database/seeders/data/personas.ts` (quem é cada uma) e `data/profiles.ts` (o que
  cada campo muda: renda, moradia, ritmo de gasto, carteira, histórico).

| Persona                  | E-mail                       | Plano (período) | Histórico | O que mostra                                                                                                                                  |
| ------------------------ | ---------------------------- | --------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Marina Duarte** (31)   | `marina.duarte@guara.test`   | Pro (anual)     | 24 meses  | O usuário típico: CLT, aluguel, sem carro, guarda e investe todo mês, perfil moderado. Tudo preenchido.                                       |
| **Rafael Nogueira** (38) | `rafael.nogueira@guara.test` | Pro (anual)     | 24 meses  | Renda alta, apartamento financiado, gasta e investe muito. Carteira grande e arrojada (20 posições, ~R$ 1,4 mi) e 3 bens.                     |
| **Camila Bastos** (28)   | `camila.bastos@guara.test`   | Plus (mensal)   | 12 meses  | Freelancer: renda irregular com meses fracos, muito delivery, sem carro. Carteira pequena, 3 metas, avisos por e-mail desligados.             |
| **Antônio Ferraz** (68)  | `antonio.ferraz@guara.test`  | Plus (anual)    | 24 meses  | Aposentado (INSS), casa quitada, um banco só, conservador. Dois anos no banco, mas o Plus mostra 12. Consentimento do banco vence em 25 dias. |
| **Lucas Pereira** (21)   | `lucas.pereira@guara.test`   | Básico (mensal) | 12 meses  | Estagiário, mora com os pais, tudo no cartão. Só 3 meses liberados, 2 tetos, sem alertas, sem metas (o Básico permite 2).                     |
| **Juliana Almeida** (41) | `juliana.almeida@guara.test` | Pro (mensal)    | 24 meses  | Duas rendas na família, casa financiada, dois filhos na escola, mercado pesado. 8 tetos, 3 bens.                                              |
| **Beatriz Campos** (34)  | `beatriz.campos@guara.test`  | Plus (anual)    | 12 meses  | Dona de loja online (MEI): recebimentos variam muito de um mês para o outro e há imposto do MEI todo mês.                                     |
| **Helena Quintana** (24) | `helena.quintana@guara.test` | Básico (mensal) | 3 meses   | Recém-formada que acabou de conectar o banco: pouco histórico, pouca carteira, sem metas.                                                     |
| **Tiago Ramos** (29)     | `tiago.ramos@guara.test`     | Básico (mensal) | nenhum    | Conta nova: sem bancos, carteira, perfil de investidor nem onboarding. Para as telas de usuário novo.                                         |

## O que cada uma tem no banco

Contas e cartões (um ou dois bancos, com poupança), lançamentos categorizados como no sync
(salário/renda, moradia, contas da casa, saúde, escola, mercado, restaurantes, transporte,
assinaturas com aumento de preço, compras parceladas, viagens, estornos, transferências entre
contas, aplicações e pagamento de fatura), faturas fechadas, compras fora do padrão nas últimas 2
semanas, assinaturas detectadas, tetos de gasto (um perto de estourar), carteira (renda fixa,
ações, FIIs, ETFs e BDRs, com aportes e fotos diárias do patrimônio), bens, metas (inclusive uma já
atingida), simulações salvas, alertas de preço (um já disparado), perfil de investidor, conversas com
o Lobo Guará, caixa de entrada com avisos lidos e por ler, uso do mês no plano, onboarding e
preferências de notificação.

## Notas

- O **CPF** só é gravado no banco local (ele é cifrado com a `ENCRYPTION_KEY` do ambiente). Num banco
  remoto, `GET /v1/me` devolve `cpfMasked: null` para as personas.
- Não há **exportações de relatório** prontas: pedir uma (PDF/CSV) gera o arquivo pelo worker, como
  para qualquer conta.
- **Cotações:** os ativos com ticker têm um valor informado de reserva; com a Brapi ligada, vale a
  cotação.
- O seed enfileira entregas de notificação no Redis da máquina que o rodou. Sem worker ali, nada
  é enviado; no Render, a fila é outra.
