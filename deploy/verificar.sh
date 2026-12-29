#!/usr/bin/env bash
# Confere a instalação: serviços, dados, funções e endereços. Só lê.
. "$(dirname "$0")/lib.sh"
exige_env
falhas=0
ruim() { printf '  \033[31mERRO\033[0m  %s\n' "$*"; falhas=$((falhas + 1)); }
igual() { if [ "$2" = "$3" ]; then ok "$1"; else ruim "$1: esperado $3, veio ${2:-nada}"; fi; }

passo "Serviços"
for s in db auth rest realtime storage api-gw functions studio app evolution redis caddy; do
  st=$(docker inspect -f '{{.State.Status}}{{if .State.Health}} {{.State.Health.Status}}{{end}}' "$(dc ps -aq $s)" 2>/dev/null || echo parado)
  case "$st" in running|"running healthy") ok "$s" ;; *) ruim "$s: $st" ;; esac
done

passo "Dados"
COPIA="$AQUI/dumps/ultimo"
if [ -f "$COPIA/contagens.txt" ]; then
  if dif=$(diff "$COPIA/contagens.txt" <(sql_vps < "$AQUI/sql/contagens.sql")); then ok "mesmas linhas da origem em todas as tabelas"
  else aviso "diferenças em relação à cópia (< origem, > aqui). No ensaio é normal em push_subscriptions e no que você usou:"; echo "$dif" | grep '^[<>]' | sed 's/^/        /'; fi
fi
if [ -f "$COPIA/permissoes.txt" ]; then
  # permissoes-novas.txt: o que as migrações aplicadas depois da cópia criam ou trocam; vale
  # no lugar da linha da cópia sobre o mesmo objeto. A linha inteira tem que bater: se a
  # função nova abrir para visitantes, continua sendo erro.
  esperado() { awk '/^#/ || !NF { next } { k = $0; sub(/ (definer|rls)=.*/, "", k) } NR == FNR { nova[k] = 1; print; next } !(k in nova)' "$AQUI/sql/permissoes-novas.txt" "$COPIA/permissoes.txt"; }
  if dif=$(diff <(esperado | LC_ALL=C sort -u) <(sql_vps < "$AQUI/sql/permissoes.sql" | LC_ALL=C sort)); then ok "permissões e regras de acesso como esperado"
  else ruim "permissões diferentes da origem. NÃO abra para o público (< origem, > aqui):"; echo "$dif" | grep '^[<>]' | head -20 | sed 's/^/        /'; fi
fi
um() { echo "$1" | sql_vps -At; }
igual "funções sem endereço da nuvem" "$(um "select count(*) from pg_proc where pronamespace='public'::regnamespace and proname <> 'functions_base_url' and prosrc like '%$NUVEM_REF%'")" 0
igual "segredos no Vault" "$(um "select count(*) from vault.decrypted_secrets where name in ('push_webhook_secret','whatsapp_webhook_secret','functions_base_url') and decrypted_secret <> ''")" 3
igual "endereço das funções" "$(um "set role postgres; select public.functions_base_url()")" http://functions:9000
igual "gatilho de novo usuário" "$(um "select count(*) from pg_trigger where tgname='on_auth_user_created'")" 1
igual "jobs cadastrados" "$(um "select count(*) from cron.job")" "$(grep -c '^select cron.schedule' "$COPIA/3-extras.sql" 2>/dev/null || echo 11)"
echo "        ligados: $(um "select count(*) from cron.job where active")"
igual "arquivos no Storage" "$(um "select count(*) from storage.objects")" "$(wc -l < "$COPIA/storage.tsv" 2>/dev/null || echo '?')"

passo "Funções (401 = no ar e recusando quem não tem o segredo)"
for f in send-push send-whatsapp; do
  igual "$f" "$(dc exec -T app node -e "fetch('http://functions:9000/$f',{method:'POST',body:'{}'}).then(r=>console.log(r.status),e=>console.log(e.message))" || true)" 401
done

passo "Pela internet"
http() { curl -s -o /dev/null -m 15 -w '%{http_code}' "$@" || true; }
app="https://$(valor DOMINIO_APP)"; api="https://$(valor DOMINIO_API)"; anon=$(valor ANON_KEY)
igual "$app" "$(http "$app/")" 200
igual "login" "$(http "$api/auth/v1/health" -H "apikey: $anon")" 200
igual "API de dados" "$(http "$api/rest/v1/plans_inexistente" -H "apikey: $anon")" 404
igual "painel do banco fechado" "$(http "$api/project/default")" 404
igual "Edge Functions fechadas" "$(http "$api/functions/v1/send-push")" 404
foto=$(um "select logo_url from public.salons where logo_url like '$api/%' limit 1")
[ -z "$foto" ] || igual "logo de um salão" "$(http "$foto")" 200

cabecalhos=$(curl -s -o /dev/null -m 15 -D - "$app/" | tr -d '\r' || true)
robos=$(grep -i '^x-robots-tag:' <<< "$cabecalhos" || true)
if [ -z "$cabecalhos" ]; then ruim "Google: o site não respondeu, não dá para conferir"
elif [ "$(valor AMBIENTE)" = producao ]; then
  if [ -z "$robos" ]; then ok "liberado para o Google"; else ruim "o site pede para o Google ignorar: $robos"; fi
else
  if [ -n "$robos" ]; then ok "ensaio escondido do Google"; else ruim "o ensaio pode aparecer no Google: rode ./ligar-no-proxy.sh"; fi
fi
redir=$(valor DOMINIO_REDIR)
[ -z "$redir" ] || igual "$redir leva ao principal" "$(curl -s -o /dev/null -m 15 -w '%{http_code} %{redirect_url}' "https://$redir/entrar" || true)" "301 $app/entrar"

if [ "$(valor PROXY_EXTERNO)" = 1 ]; then
  if [ -f "$AQUI/.entrada-ligada" ] && crontab -l 2>/dev/null | grep -qF "$AQUI/vigiar-entrada.sh"; then ok "vigia da entrada ligado"
  else ruim "vigia da entrada desligado: rode ./ligar-no-proxy.sh e ./vigiar-entrada.sh --instalar"; fi
fi

passo "Portas abertas para fora"
abertas=$(docker ps --filter label=com.docker.compose.project=zulan --format '{{.Names}} {{.Ports}}' | grep -E '0\.0\.0\.0|\[::\]' | grep -v '^zulan-caddy ' || true)
if [ -z "$abertas" ]; then ok "só o caddy"; else ruim "abertas: $abertas"; fi

if [ "$falhas" -gt 0 ]; then morre "$falhas problema(s)."; fi
passo "Tudo certo."
