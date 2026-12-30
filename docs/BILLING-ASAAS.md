# Billing — Assinatura via Asaas

Assinatura recorrente por salão. **Em produção, com cobrança real, desde 30/12/2026.**

## Planos (`src/lib/plans.ts`)

| Plano | Preço | Acesso |
|---|---|---|
| **Básico** | R$ 39,90 | Só agendamento: Agenda, Clientes, Serviços, Equipe, Horários |
| **Pro** | R$ 69,90 | Tudo (Caixa, Comissões, Estoque, Pacotes, Campanhas, Relatórios) |
| **Max** | R$ 99,90 | Tudo + WhatsApp — **"Em breve"**, não assinável até a integração existir |

Os módulos exclusivos do Pro (`PRO_ONLY_HREFS`) ficam **ocultos no menu** e **bloqueados por
URL** (guard `guardFeature`) quando o plano é Básico. No **trial**, o acesso é completo (Pro).

## Como funciona

- Cada salão tem uma linha em `salon_subscriptions` (criada automaticamente no cadastro),
  com a coluna `plan` (`basic`|`pro`|`max`).
- Status: `trialing` → `active` (pago) / `past_due` (venceu) / `canceled`.
- O painel libera o acesso se `active` **ou** (`trialing` e dentro do trial) **ou** na tolerância. Caso contrário,
  mostra a **tela de assinatura** (gate) no lugar do painel.
- "Assinar" cria cliente + assinatura no Asaas (valor = preço do plano escolhido) e redireciona
  para a página de pagamento hospedada (cliente escolhe PIX/boleto/cartão).
- O **webhook** do Asaas atualiza o status quando o pagamento é confirmado/vence. Pagamento
  confirmado grava `current_period_end` = vencimento + 1 mês (fim do dia em Brasília).
- **Tolerância:** quem atrasa usa o painel por mais 3 dias depois do vencimento, com um aviso para o dono. Vale
  também para a 1ª cobrança, contando do fim do teste grátis, desde que já tenha clicado em Assinar. O prazo está
  na função `_plano_vigente` (`20261231_pausa_agendamento_online.sql`), usada pelo painel e pelo link público, e em `GRACE_DAYS` (textos): mude nos dois.
  **A migração não foi aplicada na nuvem**; na VPS, o `03-restaurar.sh` aplica sozinho.
- **Subir de plano** cobra na hora a diferença dos dias que faltam (`src/lib/planUpgrade.ts`), numa cobrança avulsa.
  O plano só muda quando ela é paga; a data da renovação não muda e as próximas mensalidades passam ao valor novo.
  - A cobrança é reconhecida pela referência `upgrade:<salão>:<de>:<para>:<fim do período>`.
  - Diferença abaixo de R$ 5 (mínimo do Asaas, ~5 dias entre Básico e Pro) não é cobrada: vale na hora.
  - Sem pagar, nada muda. A cobrança aberta é apagada ao renovar ou cancelar.
  - Estornar a diferença volta ao plano anterior e mantém a assinatura.
- **Descer de plano** vale na renovação. **Cancelar e voltar com outro plano** antes de o período acabar também: o
  plano novo entra com o pagamento.
- **Cancelar** (botão no painel, só o dono) apaga a assinatura no Asaas — a cobrança para na hora —
  e marca `canceled`. O salão segue com acesso até `current_period_end` (função
  `salon_access_status`). Reassinar cria uma assinatura nova, com a 1ª cobrança no fim do período pago.
- **Estorno/contestação** cancelam no Asaas e cortam o acesso na hora.
- **Desistir antes de pagar** (ou devendo) também dá para fazer pelo botão. No teste grátis, o teste continua.
- **Cartão:** depois do primeiro pagamento o Asaas guarda o cartão e cobra sozinho todo mês. Pix e boleto geram
  uma cobrança por mês, que a pessoa precisa pagar.
- Cada cobrança só conta uma vez: o webhook ignora avisos de um período já pago (`decideWebhookUpdate`).
- O webhook **recusa tudo** se `ASAAS_WEBHOOK_TOKEN` não estiver configurado.

## Avisos, pausa e guarda dos dados

Regras aprovadas pelo dono em 30/12/2026:

| Quando | Regra | Situação |
|---|---|---|
| 7, 3 e 1 dia antes do fim do teste | Aviso no painel | pronto (`src/lib/avisosAssinatura.ts`) |
| 7, 3 e 1 dia antes do fim do teste | Aviso por e-mail | falta |
| 3 dias antes da mensalidade | Aviso no painel (o Asaas avisa por e-mail e SMS) | pronto |
| Dias 1 a 3 de atraso | Tudo funciona, com a data da pausa no topo | pronto |
| Depois do 3º dia | Painel pausado; o dono ainda paga e baixa os dados | pronto |
| Sem acesso, por qualquer motivo | Link público não aceita agendar, remarcar nem lista de espera; ver e cancelar, sim | pronto (`20261231_pausa_agendamento_online.sql`) |
| 30 dias de atraso | Cancela a assinatura no Asaas | falta |
| 90 dias sem acesso | Exclui os dados, com avisos 30, 7 e 1 dia antes | falta, por último |

Os 90 dias só contam a partir do anúncio da regra, e os Termos e a Privacidade precisam mudar antes da exclusão.

**Baixar meus dados** (`POST /painel/<slug>/dados`, `src/lib/exportacao/`): ZIP com planilhas e fotos. Só o dono,
com a senha digitada de novo; funciona com o painel pausado. Cada download e cada senha errada ficam em
`admin_audit_log`; 5 erros bloqueiam por 15 minutos. Tabela nova com dados do salão precisa entrar em `planilhas.ts`.

## Variáveis de ambiente (`.env.local` e Vercel)

| Variável | O que é |
|---|---|
| `ASAAS_BASE_URL` | `https://api-sandbox.asaas.com/v3` (sandbox) ou `https://api.asaas.com/v3` (produção) |
| `ASAAS_API_KEY` | Chave de API do Asaas — Configurações → Integrações → Chave de API. **Secreta.** |
| `ASAAS_WEBHOOK_TOKEN` | Token que você inventa; o mesmo valor no Webhook do Asaas |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → `service_role`. **Secreta.** |

> As chaves secretas ficam **só no servidor**. Na Vercel, adicione em Project → Settings →
> Environment Variables (sem prefixo `NEXT_PUBLIC`).

## Configurar o Webhook no Asaas

1. Asaas → **Integrações → Webhooks → Adicionar**.
2. **URL**: `https://SEU-ENDERECO/api/asaas/webhook` (o `.vercel.app` serve — webhook não
   precisa de domínio próprio).
3. **Token de autenticação**: o mesmo valor de `ASAAS_WEBHOOK_TOKEN`.
4. Eventos: `PAYMENT_RECEIVED`, `PAYMENT_CONFIRMED`, `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`,
   `PAYMENT_CHARGEBACK_REQUESTED`, `SUBSCRIPTION_DELETED` e `SUBSCRIPTION_INACTIVATED`.

## Testar (Sandbox)

1. Preencha as 5 variáveis no `.env.local` e reinicie o `npm run dev`.
2. Logado como **dono** de um salão, vá em **Assinatura** → "Assinar agora" → deve abrir a
   página de pagamento do Asaas (sandbox).
3. Pague na sandbox (o Asaas tem cartões/PIX de teste) → o webhook chega e o status vira
   `active`. Confira em `salon_subscriptions`.
4. Para testar o **gate**: no banco, ponha `trial_ends_at` no passado e `status='trialing'`
   num salão de teste → o painel deve exibir a tela de assinatura.

## Auditoria de 24/12/2026 (sandbox, na VPS)

`deploy/auditar-cobranca.sh` cria um dono e um salão fictícios, chama as mesmas ações dos botões, paga, atrasa
e estorna no sandbox, espera o webhook real e confere o banco. Apaga tudo no fim. Rode de novo depois de
qualquer mudança na cobrança. A passagem de mês é **simulada** (avisos montados pelo roteiro), porque o
sandbox não avança o calendário. O sandbox às vezes responde erro 500 sem motivo:
o roteiro tenta de novo e mostra quantas vezes. No painel, a pessoa vê "Tente de novo em instantes" e nada muda.

**Corrigido:**

1. O segundo aviso do cartão (`RECEIVED`, uns 30 dias depois do `CONFIRMED`) reativava quem estava devendo o
   mês seguinte, e o salão ficava com acesso sem pagar.
2. O mesmo aviso aplicava antes da hora a descida de plano agendada.
3. Um aviso de atraso de mês já pago derrubava quem estava em dia.
4. Quem ainda não tinha pago, ou estava devendo, não conseguia cancelar: o Asaas seguia cobrando.
5. Se o banco falhasse ao guardar a assinatura, o pagamento não achava o salão, e tentar de novo criaria
   outra assinatura.

**Decisões do dono (24/12/2026):**

- **Atraso:** 3 dias de tolerância.
- **Subir de plano:** cobra a diferença na hora.
- **Um salão em cortesia** (combinado com o dono do Zulan). Fica `active` sem assinatura no Asaas, não paga e não expira. É de propósito:
  não "corrigir". Para encerrar um dia, mudar o status em `/admin`; aí ela passa a ver a tela de planos.

**Limite conhecido:** quem paga a renovação adiantada já com outro plano (depois de cancelar e voltar) entra no plano
novo no dia do pagamento, sem acerto dos dias que restavam.

**Limite conhecido:** `active` só muda quando chega um aviso. Se a fila de webhooks do Asaas parar, quem deixar
de pagar segue com acesso. O Asaas avisa por e-mail quando a fila para: não ignore esse e-mail.

## Ligar a cobrança de verdade (na VPS)

Feito em 30/12/2026, menos o passo 5. Fica aqui para refazer, se um dia precisar.

1. Conta do Asaas de produção aprovada, com os dados para receber preenchidos.
2. Em produção (`AMBIENTE=producao`), com as correções acima publicadas.
3. Asaas → Integrações → Chave de API: gerar uma chave só para o Zulan (`$aact_prod_…`). Salvar em um arquivo
   e mandar para a VPS por `scp`. Nunca pelo chat nem pelo GitHub.
4. Na VPS: `./ligar-asaas.sh /caminho/chave.txt` e digitar `ligar`. Depois, apagar o arquivo.
5. **Primeira cobrança real:** assinar com um salão próprio, pagar com cartão, conferir que ficou "Ativa" e
   estornar pelo Asaas. O salão deve ficar cancelado na hora.
6. Conferir no Asaas quais avisos ao cliente (e-mail, SMS, WhatsApp) estão ligados e se têm custo.
7. Apagar a chave e o webhook `Zulan — ensaio VPS` da conta de sandbox.
