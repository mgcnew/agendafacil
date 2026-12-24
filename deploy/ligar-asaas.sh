#!/usr/bin/env bash
# Liga a cobrança do Asaas: confere a chave, grava no .env, reinicia só o site e
# cadastra (ou atualiza) o webhook.
#   ./ligar-asaas.sh /caminho/chave.txt
# AMBIENTE=producao só aceita chave de produção; AMBIENTE=teste, só do sandbox.
# A chave vem de um arquivo para não ficar no histórico do terminal.
. "$(dirname "$0")/lib.sh"
exige_env
umask 077
ARQ=${1:-}; [ -f "$ARQ" ] || morre "uso: ./ligar-asaas.sh /caminho/chave.txt"
CHAVE=$(tr -d '\r\n\t "' < "$ARQ" | tr -d "'")
AMBIENTE=$(valor AMBIENTE); APP="https://$(valor DOMINIO_APP)"
case "$AMBIENTE" in
  producao) PREFIXO='$aact_prod_'; BASE=https://api.asaas.com/v3
            case "$APP" in https://teste.*) morre "AMBIENTE=producao com o domínio de teste." ;; esac ;;
  teste)    PREFIXO='$aact_hmlg_'; BASE=https://api-sandbox.asaas.com/v3 ;;
  *) morre "AMBIENTE precisa ser teste ou producao." ;;
esac
case "$CHAVE" in "$PREFIXO"*) ;; *) morre "em AMBIENTE=$AMBIENTE a chave precisa começar com $PREFIXO. Nada foi alterado." ;; esac

passo "Conferindo a chave ($AMBIENTE)"
# Pela entrada padrão, para a chave não aparecer na lista de processos.
cod=$(printf 'header = "access_token: %s"\n' "$CHAVE" | curl -s -o /dev/null -m 20 -w '%{http_code}' -K - "$BASE/customers?limit=1" || true)
[ "$cod" = 200 ] || morre "o Asaas recusou a chave (HTTP $cod). Nada foi alterado."
ok "o Asaas aceitou a chave"

# Cliente do sandbox não existe na conta de produção: assinar daria erro.
if [ "$BASE" != "$(valor ASAAS_BASE_URL)" ]; then
  n=$(echo "select count(*) from public.salon_subscriptions where asaas_customer_id is not null or asaas_subscription_id is not null" | sql_vps -At)
  [ "$n" = 0 ] || morre "$n salão(ões) ainda ligados à conta anterior do Asaas. Resolva antes de trocar. Nada foi alterado."
  ok "nenhum salão ligado à conta anterior"
fi
[ "$AMBIENTE" != producao ] || confirma "A partir daqui o botão Assinar gera cobranças DE VERDADE em $APP." ligar

COPIA="$ENV_ARQ.antes-asaas-$(date +%Y%m%d-%H%M%S)"; cp -p "$ENV_ARQ" "$COPIA"
desfaz() { cp -p "$COPIA" "$ENV_ARQ"; dc up -d --no-deps app >/dev/null 2>&1 || true; morre "$1 Voltei à configuração anterior."; }
[ "$BASE" = "$(valor ASAAS_BASE_URL)" ] && [ -n "$(valor ASAAS_WEBHOOK_TOKEN)" ] || grava ASAAS_WEBHOOK_TOKEN "$(openssl rand -hex 32)"
grava ASAAS_BASE_URL "$BASE"
grava ASAAS_API_KEY "'$CHAVE'"

passo "Reiniciando o site"
dc up -d --no-deps app >/dev/null 2>&1 || desfaz "o site não reiniciou."
( espera_saudavel app ) || desfaz "o site não voltou."

passo "Webhook"
dc exec -T -e SITE="$APP" app node --input-type=module - < "$AQUI/asaas-webhook.mjs" || desfaz "não consegui cadastrar o webhook."
corpo='{"event":"PAYMENT_CREATED","payment":{"id":"pay_teste","subscription":"sub_teste"}}'
cod=$(curl -s -o /dev/null -m 15 -w '%{http_code}' -X POST -H 'content-type: application/json' -d "$corpo" "$APP/api/asaas/webhook" || true)
[ "$cod" = 401 ] || desfaz "o webhook deveria recusar aviso sem token (veio $cod)."
cod=$(printf 'header = "asaas-access-token: %s"\n' "$(valor ASAAS_WEBHOOK_TOKEN)" | curl -s -o /dev/null -m 15 -w '%{http_code}' -K - -X POST -H 'content-type: application/json' -d "$corpo" "$APP/api/asaas/webhook" || true)
[ "$cod" = 200 ] || desfaz "o webhook não aceitou o token (veio $cod)."
ok "recusa sem token e aceita com token"

passo "Cobrança ligada em $AMBIENTE."
echo "Apague o arquivo da chave: $ARQ"
echo "Configuração anterior guardada em $(basename "$COPIA")"
