# Migração para a VPS — roteiro

> **Situação em 23/12/2026:** ensaio no ar em https://teste.zulan.com.br; a produção continua na
> Vercel + Supabase Cloud. O que já foi feito e o que falta: [CONTINUAR-VPS.md](CONTINUAR-VPS.md).

Tudo roda **na VPS**, por SSH. O computador que você usar só precisa de um terminal.

## O que muda de lugar

| Peça | Hoje | Depois |
|---|---|---|
| App Next.js | Vercel | container `app` |
| Banco, login, arquivos, funções | Supabase Cloud (`lllibsgqpvgmpurzmram`) | Supabase oficial em containers |
| WhatsApp (Evolution) | Integrator, banco em Oregon | container `evolution` |
| HTTPS | Vercel | container `caddy` (certificado automático) |
| Asaas, Firebase, Resend | externos | continuam externos |

Só o Caddy fica aberto para a internet. O painel do banco e o da Evolution só abrem por túnel SSH.

---

## Parte 1 — Antes de sentar na outra máquina

Junte num gerenciador de senhas. **Nada disto está no GitHub:**

- [ ] **Acesso SSH à VPS** com um usuário que tenha `sudo`.
- [ ] **Variáveis da Vercel** (Settings → Environment Variables): Firebase (7 valores), OpenAI,
      DeepSeek e Asaas. Não conte com o `.env.local`: nele há chaves vazias. As marcadas como
      "Sensitive" a Vercel não mostra; gere outra no próprio serviço.
- [ ] **Asaas sandbox:** chave e token de webhook, para o ensaio.
- [ ] **Resend:** uma API Key para o e-mail. Ver `supabase/email-templates/SETUP-SMTP.md`.
- [ ] **Firebase:** o JSON da conta de serviço (Configurações do projeto → Contas de serviço).
- [ ] **Senha do banco do Supabase.** Se não lembrar, crie outra em Database → Settings.
      O app não usa essa senha, então trocar não derruba nada.
- [ ] **Acesso ao DNS** de `zulan.com.br` (Hostinger).
- [ ] **Backup:** uma conta de armazenamento externo (Cloudflare R2, Backblaze ou S3).

Os segredos do WhatsApp, do push e do banco são **novos**: o script gera.

---

## Parte 2 — Ensaio (não afeta a produção)

### 2.1 DNS do ensaio

Na Hostinger, dois registros `A` para o IP da VPS: `teste` e `api-teste`.

### 2.2 Preparar

```bash
sudo mkdir -p /opt/zulan && sudo chown $USER /opt/zulan
git clone -b infra/vps https://github.com/mgcnew/agendafacil.git /opt/zulan/app
cd /opt/zulan/app/deploy
./00-checar.sh        # diz o que falta; não muda nada
./01-preparar.sh      # baixa o Supabase oficial e cria o .env com os segredos
nano .env             # preencha a parte PREENCHER (deixe AMBIENTE=teste)
./00-checar.sh        # de novo, agora confere domínios e campos
```

Se o repositório for privado, o `git clone` pede um token do GitHub com leitura.
Se faltar o Docker: https://docs.docker.com/engine/install/

### 2.3 Copiar os dados e subir

```bash
./02-exportar.sh          # copia o banco da nuvem (só leitura)
./03-restaurar.sh         # sobe o Supabase e carrega a cópia
./04-copiar-arquivos.sh   # logos e galeria
./dc build app            # gera a imagem do site (alguns minutos)
./dc up -d                # sobe o resto
./verificar.sh            # confere tudo
```

O `02` pede a conexão do Supabase: botão **Connect** → **Session pooler**, já com a senha.

### 2.4 Testar em https://teste.zulan.com.br

- [ ] Entrar com um usuário existente, com a senha de sempre
- [ ] Agenda, caixa e ficha de cliente abrem com os dados certos
- [ ] Logos e galeria aparecem; enviar uma foto nova funciona
- [ ] Agendar pelo link público do salão
- [ ] "Esqueci a senha" chega no e-mail e abre o link certo
- [ ] Ativar as notificações num celular **seu** e receber um push
- [ ] WhatsApp: conectar um número **de teste** (nunca o do salão), rodar
      `./05-ligar-jobs.sh`, agendar para o **seu** telefone e receber a mensagem

**O ensaio usa dados reais. Proteções já embutidas:** com `AMBIENTE=teste`, os celulares da equipe
e a fila de mensagens são apagados da cópia, e os jobs de aniversário, lembrete e recuperação não
ligam. Mesmo assim, não altere o horário de clientes reais com o WhatsApp conectado.
Login por biometria não funciona no ensaio: ela é presa ao domínio `zulan.com.br`.

### 2.5 Backup

```bash
sudo apt install rclone && rclone config     # cria o destino, ex.: "r2"
nano .env                                    # RCLONE_DESTINO=r2:zulan-backups
./backup.sh
```

- [ ] Agendar: `crontab -e` e colar
      `30 4 * * * /opt/zulan/app/deploy/backup.sh >> /opt/zulan/backup.log 2>&1`
- [ ] **Testar a volta** (ver "Restaurar um backup"). Backup nunca restaurado não conta.

---

## Parte 3 — Virada

Escolha um horário com o salão fechado e avise antes. Reserve duas horas.

**Domínio, feito em 29/12/2026 (Hostinger):** TTL de `@` e `www` baixado de 14400 para 300 e registro `A`
de `api` criado para a VPS. **Caminho de volta:** `@` = `A 216.198.79.1`;
`www` = `CNAME 3bef90e79de28c60.vercel-dns-017.com.`

1. **Parar a nuvem.** No SQL Editor do Supabase:
   ```sql
   select cron.alter_job(jobid, active := false) from cron.job;
   ```
   Na Vercel, pause o projeto. A partir daqui ninguém agenda.
2. **Trocar o `.env`:**
   ```
   AMBIENTE=producao
   DOMINIO_APP=zulan.com.br
   DOMINIO_API=api.zulan.com.br
   DOMINIO_REDIR=www.zulan.com.br
   APP_IMAGE=zulan-app:local
   ```
3. **Copiar de novo e subir:**
   ```bash
   ./02-exportar.sh && ./03-restaurar.sh --zerar && ./04-copiar-arquivos.sh
   ./dc build app && ./dc up -d
   ```
4. **DNS:** `@` e `www` viram registros `A` para a VPS (o `www` hoje é `CNAME`: apague-o antes).
   Não mexa nos registros do Resend.
5. **Porta de entrada, só com `PROXY_EXTERNO=1`:** confira com `./ligar-no-proxy.sh --mostrar` e rode
   `./ligar-no-proxy.sh`. Só depois do DNS: antes disso o certificado seria recusado. Com
   `AMBIENTE=producao` ele libera o Google e trata o `www`.
6. **`./verificar.sh`** até dar tudo certo. O certificado pode levar alguns minutos.
7. **Asaas (produção):** `./ligar-asaas.sh /caminho/chave.txt`. Pode ficar para outro dia: ver
   "Ligar a cobrança de verdade" em [BILLING-ASAAS.md](BILLING-ASAAS.md). Até lá o site segue no sandbox:
   ninguém deve clicar em Assinar.
8. **Salões:** entrar de novo, **ler o QR do WhatsApp** (2 conectados na nuvem em 24/12/2026) e reativar as notificações se não chegarem.
9. **`./05-ligar-jobs.sh`** — só agora. A partir daqui o sistema fala com clientes.
10. Fazer um agendamento de ponta a ponta com o salão, e rodar `./backup.sh`.

### Se der errado

Volte os registros `@` e `www` anotados, reative o projeto na Vercel e religue os jobs no SQL Editor:
`select cron.alter_job(jobid, active := true) from cron.job;`. Na VPS: `./05-ligar-jobs.sh --desligar`.
O que foi agendado na VPS nesse meio tempo **não volta sozinho** para a nuvem, então decida cedo.

### Depois de uma semana estável

- [ ] Juntar `infra/vps` na `master`
- [ ] Backup externo conferido → pausar e só então excluir o `salao-br`
- [ ] Desconectar a Vercel e encerrar a Evolution na Integrator
- [ ] Apagar `deploy/dumps` e `/opt/zulan/dados/antigo-*` (dados reais de clientes)

---

## Dia a dia

**Publicar uma versão nova, direto na VPS:** `git pull && ./dc build app && ./dc up -d app`

**Pelo GitHub Actions:** crie o Environment `producao`, cole nele a saída de
`./variaveis-github.sh` e os secrets `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` e `VPS_KNOWN_HOSTS`
(saída de `ssh-keyscan <ip>`). Depois: Actions → Deploy na VPS → Run workflow. Se a versão nova não
subir, o script volta para a anterior. O botão só aparece depois que o arquivo estiver na `master`.

**Ver o que está acontecendo:** `./dc ps` e `./dc logs -f app`

**Abrir os painéis** (do seu computador, com o túnel aberto):
```bash
ssh -L 8000:127.0.0.1:8000 -L 8081:127.0.0.1:8081 usuario@ip-da-vps
```
Banco: http://localhost:8000 (usuário e senha: `DASHBOARD_*` do `.env`).
Evolution: http://localhost:8081/manager (chave: `EVOLUTION_API_KEY`).

**Mudou o banco?** Rode o arquivo da pasta `supabase/migrations`:
```bash
./dc exec -T db psql -U postgres -h 127.0.0.1 -v ON_ERROR_STOP=1 -1 < ../supabase/migrations/ARQUIVO.sql
```

**Mudou uma Edge Function?** `git pull && ./dc restart functions`

**Restaurar um backup:**
```bash
tar -xzf backups/zulan-DATA.tar.gz -C /opt/zulan
./03-restaurar.sh --zerar /opt/zulan/zulan-DATA
./dc up -d && ./verificar.sh && ./05-ligar-jobs.sh
```
O backup não inclui as sessões do WhatsApp (é só ler o QR de novo) nem o `.env`:
**guarde uma cópia do `.env` no gerenciador de senhas.**

**Atualizar o Supabase:** leia o `CHANGELOG.md` da pasta `docker` oficial, troque `SUPABASE_COMMIT`
em `lib.sh`, faça backup e rode `./01-preparar.sh && ./dc up -d`. Teste antes num ensaio.

## Coisas que um dump comum perderia (os scripts já tratam)

- **Permissões:** 67 funções são fechadas para visitantes. O banco novo as abriria sozinho; o
  `sql/antes.sql` impede e o `verificar.sh` compara tudo com a origem. Uma migração nova que só existe
  na VPS e cria função, tabela ou regra precisa da linha dela em `deploy/sql/permissoes-novas.txt`.
- **Fotos:** 32 registros guardam o endereço completo do Supabase Cloud. São reescritos.
- **Endereço das Edge Functions:** estava fixo em 4 funções do banco. Agora vem do Vault
  (`supabase/migrations/20261222_functions_base_url.sql`). **Não foi aplicada na nuvem**, e não
  precisa: o `03-restaurar.sh` aplica na VPS.
- **Fora do schema public:** 11 jobs, o gatilho que cria o perfil no cadastro, 3 políticas do Storage.
- **Login:** as senhas continuam valendo, mas todo mundo precisa entrar de novo.

## Achado à parte: atualização ao vivo desligada

A publicação `supabase_realtime` está **sem nenhuma tabela** na nuvem, então a agenda e o sino não
recebem atualização ao vivo hoje. Corrigido para a VPS pela migração `20261225_comissoes_e_ao_vivo.sql`, que o
`03-restaurar.sh` aplica. Na nuvem continua desligada. Detalhes em [DESEMPENHO.md](DESEMPENHO.md).

## Para o Claude que continuar daqui

1. Leia este arquivo e `deploy/lib.sh`. Veja também o [CONTINUAR-VPS.md](CONTINUAR-VPS.md).
2. `deploy/.env`, `deploy/dumps` e `deploy/backups` têm segredos e dados pessoais: não mostre nem commite.
3. Não aplique nada no projeto da nuvem sem o dono pedir.

## Quando a VPS já tem outro sistema

Se outro sistema já usa as portas 80 e 443, ponha `PROXY_EXTERNO=1` no `deploy/.env` antes do `00-checar.sh`:

- o caddy do Zulan não abre porta para fora (só `127.0.0.1:8082`, para conferência);
- cada serviço ganha teto de memória e, se faltar, o sistema derruba o Zulan antes do vizinho;
- `./ligar-no-proxy.sh` faz o Caddy do vizinho encaminhar os domínios do Zulan, sem reiniciar nada. Se algo mudar no site dele, o script desfaz sozinho. `--desligar` volta ao original.

Essa ligação some quando o contêiner web do vizinho reinicia ou é atualizado. Rode `./vigiar-entrada.sh --instalar` uma vez: ele confere a cada minuto e religa sozinho (`--remover` desfaz). Quem desliga com `--desligar` não é religado.

Para montar o site sem apertar a memória do vizinho, use um builder com teto:

```bash
docker buildx create --name zulan --driver docker-container --driver-opt memory=2600m --driver-opt memory-swap=2600m
./dc build --builder zulan app
```
