#!/usr/bin/env bash
# Faz o Caddy de outro sistema desta VPS encaminhar os domínios do Zulan.
# Não reinicia nada e não muda arquivos do outro sistema. Se o contêiner dele reiniciar,
# volta ao normal sozinho: o vigiar-entrada.sh religa em até um minuto.
#   ./ligar-no-proxy.sh            liga
#   ./ligar-no-proxy.sh --desligar volta à configuração original
#   ./ligar-no-proxy.sh --mostrar  só mostra o que seria aplicado
. "$(dirname "$0")/lib.sh"
exige_env
WEB=${PROXY_CONTEINER:-doiscoracoes-web-1}
ORIG=/etc/caddy/Caddyfile
NOVO=/tmp/Caddyfile.com-zulan
# Existe enquanto a ligação deve ficar de pé (ver vigiar-entrada.sh).
MARCA=${PROXY_MARCA:-$AQUI/.entrada-ligada}
app=$(valor DOMINIO_APP); api=$(valor DOMINIO_API); redir=$(valor DOMINIO_REDIR); ambiente=$(valor AMBIENTE)

# Só o ensaio pede para os buscadores ignorarem o site. Na produção, isso tiraria
# o Zulan do Google.
blocos() {
  printf '\n%s, %s {\n' "$app" "$api"
  [ "$ambiente" = producao ] || printf '\theader X-Robots-Tag "noindex, nofollow"\n'
  printf '\treverse_proxy zulan-caddy:80\n}\n'
  [ -z "$redir" ] || printf '\n%s {\n\tredir https://%s{uri} permanent\n}\n' "$redir" "$app"
}
case "$ambiente" in teste|producao) ;; *) morre "AMBIENTE precisa ser teste ou producao." ;; esac
if [ "${1:-}" = --mostrar ]; then blocos; exit; fi

principal=$(docker exec "$WEB" printenv DOMINIO)
codigo() { curl -s -o /dev/null -m 10 -w '%{http_code}' "https://$principal$1" || true; }
recarrega() { docker exec "$WEB" caddy reload --config "$1" --adapter caddyfile; }

if [ "${1:-}" = --desligar ]; then rm -f "$MARCA"; recarrega "$ORIG"; ok "configuração original"; exit; fi

antes="$(codigo /) $(codigo /api/saude)"
{ docker exec "$WEB" cat "$ORIG"; blocos; } |
  docker exec -i "$WEB" sh -c "cat > $NOVO"
docker exec "$WEB" caddy validate --config "$NOVO" --adapter caddyfile >/dev/null 2>&1 || morre "configuração inválida; nada foi aplicado."
ok "configuração válida"
recarrega "$NOVO" >/dev/null 2>&1 || morre "o Caddy recusou; continua na configuração anterior."
sleep 2
depois="$(codigo /) $(codigo /api/saude)"
if [ "$antes" != "$depois" ]; then recarrega "$ORIG"; morre "o outro site mudou ($antes -> $depois). Voltei à configuração original."; fi
ok "$principal igual a antes ($depois)"
touch "$MARCA"
