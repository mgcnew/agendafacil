#!/usr/bin/env bash
# Religa o Zulan na entrada do outro sistema quando ela reinicia ou é atualizada.
# Roda a cada minuto pelo cron. Só lê, a menos que os domínios tenham sumido de lá.
# Quem desliga com ./ligar-no-proxy.sh --desligar não é religado.
#   ./vigiar-entrada.sh             confere agora
#   ./vigiar-entrada.sh --instalar  agenda no cron
#   ./vigiar-entrada.sh --remover   tira do cron
. "$(dirname "$0")/lib.sh"
exige_env
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
WEB=${PROXY_CONTEINER:-doiscoracoes-web-1}
MARCA=${PROXY_MARCA:-$AQUI/.entrada-ligada}
LOG=${VIGIA_LOG:-/opt/zulan/vigia-entrada.log}
LINHA="* * * * * $AQUI/vigiar-entrada.sh >> $LOG 2>&1"

sem_vigia() { crontab -l 2>/dev/null | grep -vF "$AQUI/vigiar-entrada.sh" || true; }
case "${1:-}" in
  --instalar) { sem_vigia; echo "$LINHA"; } | crontab -; ok "vigia agendado, a cada minuto"; exit ;;
  --remover) sem_vigia | crontab -; ok "vigia removido"; exit ;;
esac

[ -f "$MARCA" ] || exit 0
exec 9> "$MARCA.trava"
flock -n 9 || exit 0

# Configuração em uso (não a do arquivo). Vazia = o contêiner ainda está subindo.
config=$(timeout 10 docker exec "$WEB" wget -qO- http://127.0.0.1:2019/config/ 2>/dev/null || true)
falta=
for d in "$(valor DOMINIO_APP)" "$(valor DOMINIO_API)" "$(valor DOMINIO_REDIR)"; do
  [ -z "$d" ] || grep -qF "\"$d\"" <<< "$config" || falta="$falta $d"
done
FALHAS="$MARCA.falhas"
if [ -z "$falta" ]; then rm -f "$FALHAS"; exit 0; fi

n=$(($(cat "$FALHAS" 2>/dev/null || echo 0) + 1)); echo "$n" > "$FALHAS"
# Depois de 5 tentativas, uma a cada 15 minutos: não insiste sem parar no outro sistema.
[ "$n" -le 5 ] || [ $((n % 15)) = 0 ] || exit 0
quando=$(date '+%F %T')
if [ -z "$config" ]; then echo "$quando a entrada ($WEB) não respondeu (tentativa $n)"; exit 0; fi
if saida=$(timeout 50 "$AQUI/ligar-no-proxy.sh" 2>&1 9>&-); then
  rm -f "$FALHAS"; echo "$quando religado:$falta"
else
  echo "$quando não consegui religar (tentativa $n): $(tail -1 <<< "$saida")"
fi
