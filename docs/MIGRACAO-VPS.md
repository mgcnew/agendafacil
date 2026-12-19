# Migração para VPS — plano

> Status: **planejado, não iniciado** (19/12/2026).
> Este documento é o ponto de partida para executar a migração em outra máquina.
> Nenhum arquivo de infraestrutura (Dockerfile, compose etc.) foi criado ainda.

## Objetivo

Tirar o Zulan da Vercel + Supabase Cloud + Evolution hospedada e rodar **tudo numa VPS própria
em São Paulo**, num único **Docker Compose**: app Next.js, Supabase self-hosted e Evolution API.

**Por que agora:** só **um salão** usa o sistema hoje. Uma janela de manutenção curta e
reconectar o WhatsApp por QR custam pouco agora e muito depois que entrarem mais salões.

## Situação atual

| Peça | Onde roda hoje | Observação |
|---|---|---|
| App Next.js 16 | Vercel, região `gru1` (São Paulo) | `vercel.json` só fixa a região; sem crons nem pacotes `@vercel/*` |
| Banco + Auth + Storage | Supabase Cloud, projeto `salao-br` (`lllibsgqpvgmpurzmram`), `sa-east-1` | Postgres 17 |
| Edge Functions | Supabase Cloud | `send-push`, `send-whatsapp` |
| WhatsApp | Evolution API na Integrator, com o banco em **Oregon** | cada mensagem cruza até os EUA e volta |
| Pagamentos | Asaas (externo, continua externo) | webhook aponta para o app |
| Push | Firebase (externo, continua externo) | |

### Tamanho dos dados (19/12/2026)

- Banco: **68 MB**, 12 usuários no `auth.users`
- Storage: **32 arquivos, ~3,7 MB**, buckets `logos` e `gallery`
- 107 migrations em `supabase/migrations/`

O volume é pequeno: dump e restore levam minutos.

### Recursos do Supabase que o app usa

O app usa muito mais do que o banco, por isso **trocar o Supabase por Postgres puro não é viável**
(reescreveria metade do app). O caminho é **Supabase self-hosted**.

- **Auth:** login, cadastro, `verifyOtp`, troca de senha, `auth.admin.generateLink`
- **PostgREST:** queries e **40 arquivos com `.rpc()`**
- **Storage:** logos e galeria (`next.config.ts` libera imagens de `**.supabase.co`)
- **Realtime:** 2 telas
- **Edge Functions:** `send-push`, `send-whatsapp`
- **Extensões:** `pg_cron 1.6.4`, `pg_net 0.20.3`, `pg_stat_statements`, `pgcrypto`, `supabase_vault`, `uuid-ossp`
- **Vault:** 2 segredos, `push_webhook_secret` e `whatsapp_webhook_secret`
- **pg_cron:** 11 jobs:
  - `mrr-daily-snapshot` (03:05)
  - `appointment-reminders-daily` (23:00)
  - `reset-demo-salons` (06:00)
  - `whatsapp-drain` (a cada minuto)
  - `whatsapp-unstick` (a cada 10 minutos)
  - `whatsapp-reminders`, `whatsapp-reviews`, `whatsapp-birthdays`, `whatsapp-winback-auto`, `whatsapp-service-returns` e `whatsapp-package-reminders` (de hora em hora)

### ⚠️ URLs fixas dentro do banco

Funções SQL chamam as Edge Functions via `pg_net` com a URL **fixa no código**:

```
https://lllibsgqpvgmpurzmram.supabase.co/functions/v1/send-push
https://lllibsgqpvgmpurzmram.supabase.co/functions/v1/send-whatsapp
```

Aparecem em:
- `20260703_notify_appointment_inapp.sql`
- `20260703_notify_appointment_push.sql`
- `20260713_appointment_reminder_notifications.sql`
- `20260714_appointment_waitlist.sql`
- `20260716_demo_mode_notify.sql`
- `20260727_whatsapp_cron.sql`
- `20260731_aviso_de_secretaria.sql` (2x)

Depois do restore, essas funções continuariam chamando o Supabase Cloud.
**Antes da migração**, criar uma migration que tire a URL do código, lendo de um segredo do
Vault (ex.: `functions_base_url`) e recriando as funções afetadas. Assim, na VPS, basta trocar o
valor do segredo. Dentro do Docker, o valor será `http://kong:8000/functions/v1`.

### Variáveis de ambiente

**App (Next.js):**
- Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- Site: `NEXT_PUBLIC_SITE_URL`
- Firebase: `NEXT_PUBLIC_FIREBASE_*`, 7 variáveis
- Asaas: `ASAAS_API_KEY`, `ASAAS_BASE_URL`, `ASAAS_WEBHOOK_TOKEN`
- WhatsApp: `EVOLUTION_URL`, `EVOLUTION_API_KEY`, `WHATSAPP_INBOUND_SECRET`
- IA: `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`

**Edge Functions:**
- Supabase: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
- Push: `FIREBASE_SERVICE_ACCOUNT_JSON`, `PUSH_WEBHOOK_SECRET`
- WhatsApp: `EVOLUTION_URL`, `EVOLUTION_API_KEY`, `WHATSAPP_DRIVER`, `WHATSAPP_WEBHOOK_SECRET`

Os valores atuais estão na Vercel (Settings → Environment Variables) e no Supabase
(Edge Functions → Secrets). **Nunca commitar valores.**

### Como o app usa a Evolution

- `src/lib/whatsapp/evolution.ts`: cria uma instância **por salão** (`/instance/create`), conecta
  por QR (`/instance/connect`), consulta o estado e faz logout/delete.
- O envio sai de `/message/sendText`, pelo app e pela Edge Function `send-whatsapp`
  (`supabase/functions/send-whatsapp/drivers.ts`).
- As mensagens recebidas chegam pelo webhook `src/app/api/whatsapp/webhook/route.ts`.

Consequência: **não é preciso migrar o banco da Evolution**. Na nova instalação, o salão lê o
QR de novo pela tela que o app já tem.

## Arquitetura alvo

```
VPS São Paulo — docker compose
├── caddy        → HTTPS automático (Let's Encrypt); única coisa exposta (80/443)
│                  seudominio.com.br      → app:3000
│                  api.seudominio.com.br  → kong:8000
├── app          → Next.js (imagem gerada no GitHub Actions, VPS só faz pull)
├── evolution    → Evolution API (WhatsApp); interno: http://evolution:8080
├── redis        → cache da Evolution
└── supabase (compose oficial: github.com/supabase/supabase, pasta docker/)
    ├── db         → Postgres 17 (bancos: postgres + evolution)
    ├── kong       → gateway da API
    ├── auth       → GoTrue
    ├── rest       → PostgREST
    ├── realtime
    ├── storage    → arquivos em volume persistente
    ├── functions  → edge-runtime com send-push e send-whatsapp
    ├── meta
    └── studio     → painel do banco (NÃO expor sem senha; ideal: só via túnel SSH)
```

Comunicação interna, sem passar pela internet:
- App → Evolution: `EVOLUTION_URL=http://evolution:8080`
- Evolution → webhook: `http://app:3000/api/whatsapp/webhook`
- Edge Functions → Evolution: `http://evolution:8080`
- `pg_net` → Edge Functions: `http://kong:8000/functions/v1/...`

O browser precisa de URL pública para o Supabase: `NEXT_PUBLIC_SUPABASE_URL=https://api.seudominio.com.br`.

### Requisitos da VPS

- **Mínimo de 4 vCPU, 8 GB de RAM e 80 GB de SSD.** O Supabase self-hosted sobe ~10 containers.
- Ubuntu 22.04/24.04, Docker + Docker Compose.
- Firewall: só 22, 80 e 443. **Nunca expor 5432 (Postgres), 8000 (Kong direto) nem o Studio.**
- ❓ **A confirmar:** CPU/RAM/disco da VPS atual de São Paulo.
- ❓ **A confirmar:** domínio definitivo e o subdomínio da API.

## Arquivos a criar no repositório

1. **`Dockerfile`** (multi-stage, Node 22 alpine), executando `server.js` do standalone.
2. **`next.config.ts`:**
   - adicionar `output: "standalone"`;
   - incluir o novo domínio em `images.remotePatterns`, mantendo `**.supabase.co` até a virada.
3. **`.dockerignore`**
4. **`deploy/docker-compose.yml`**: compose oficial do Supabase + `app` + `evolution` + `redis` + `caddy`.
5. **`deploy/Caddyfile`**
6. **`deploy/.env.example`**: todas as variáveis, sem valores.
7. **`.github/workflows/deploy.yml`**:
   - build da imagem e push para o GHCR (`ghcr.io/mgcnew/agendafacil`);
   - via SSH na VPS: `docker compose pull app && docker compose up -d app`.
   - O mesmo esquema já usado no outro projeto.
   - Atenção: as variáveis `NEXT_PUBLIC_*` são embutidas **no build**. Precisam ser passadas como build args no Actions.
8. **Migration** que tira a URL fixa das Edge Functions (ver acima).
9. **`deploy/backup.sh`** + cron no host: `pg_dump` diário compactado, enviado **para fora da VPS** (bucket S3/Backblaze/R2), com retenção.

## Passo a passo

### Fase 1 — Preparar (sem mexer em produção)
- [ ] Confirmar a configuração da VPS e o domínio.
- [ ] Criar os arquivos da lista acima numa branch.
- [ ] Criar e aplicar no Supabase Cloud a migration da URL via Vault. Funciona igual hoje, só muda de onde lê a URL.

### Fase 2 — Ensaio local (Docker Desktop no PC)
- [ ] Subir o compose local.
- [ ] `pg_dump` do Supabase Cloud com `--schema=public --schema=auth --schema=storage` + roles; restaurar no Postgres local.
  - Connection string em Supabase → Project Settings → Database.
  - Usar a mesma versão major (17) do `pg_dump`.
- [ ] Copiar os 32 arquivos dos buckets `logos` e `gallery` para o Storage local.
- [ ] Recriar os 11 jobs do pg_cron. Conferir se vieram no dump (`select * from cron.job`).
- [ ] Recriar os segredos do Vault (`push_webhook_secret`, `whatsapp_webhook_secret`, `functions_base_url`).
- [ ] Testar:
  - login com usuário existente (a senha antiga tem que funcionar);
  - agenda, upload de logo e realtime;
  - push e WhatsApp com uma instância de teste.

### Fase 3 — VPS em subdomínio de teste
- [ ] Instalar Docker na VPS, clonar o repo e preencher `deploy/.env` com os segredos **novos**:
  - `JWT_SECRET`, gerando `ANON_KEY` e `SERVICE_ROLE_KEY`;
  - `POSTGRES_PASSWORD`;
  - senha do Studio;
  - API key da Evolution.
- [ ] Configurar o SMTP do Auth. Ver `supabase/email-templates/SETUP-SMTP.md` e copiar os templates `confirm-signup.html` e `reset-password.html`.
- [ ] Subir em `teste.seudominio.com.br` / `api-teste.seudominio.com.br` e repetir os testes da Fase 2.
- [ ] Configurar o backup e **testar um restore** dele.

### Fase 4 — Virada (janela de manutenção, avisar o salão)
- [ ] Pausar escrita: manutenção no app atual.
- [ ] Dump final do Supabase Cloud e restore na VPS. Copiar os arquivos do Storage de novo.
- [ ] Atualizar o DNS do domínio principal para a VPS.
- [ ] No novo Auth: Site URL + Redirect URLs com o domínio final.
- [ ] Asaas: trocar a URL do webhook.
- [ ] WhatsApp: o salão **lê o QR de novo** na nova Evolution.
- [ ] Passkeys (WebAuthn) continuam funcionando **se o domínio for o mesmo**. Se mudar, precisam ser recadastradas.
- [ ] Testar o fluxo completo com o salão.

### Fase 5 — Desligar o antigo (depois de alguns dias estável)
- [ ] Desconectar o projeto da Vercel.
- [ ] Pausar e depois excluir o projeto Supabase Cloud `salao-br`, **só depois de ter backup da VPS testado**.
- [ ] Encerrar a Evolution na Integrator.
- [ ] Remover `**.supabase.co` do `next.config.ts` e apagar `vercel.json`.

## Responsabilidades que passam a ser nossas

- **Backup:** diário, fora da VPS, com restore testado. É o item mais crítico.
- **Atualizações:** Supabase (imagens do compose), Evolution, Docker e sistema.
- **Monitoramento:** disco cheio derruba o Postgres. Ter alerta de disco e de uptime (ex.: Uptime Kuma).
- **Segurança:** firewall, SSH só por chave, Studio fechado.

## Para quem for continuar (inclusive o Claude)

1. Ler este documento e o `AGENTS.md`. O Next 16 tem mudanças: consultar `node_modules/next/dist/docs/`.
2. Responder os ❓ acima: configuração da VPS e domínio.
3. Começar pela **Fase 1**, numa branch, sem tocar em produção.
