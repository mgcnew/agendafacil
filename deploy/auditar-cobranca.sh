#!/usr/bin/env bash
# Testa toda a cobrança no SANDBOX do Asaas, com um salão fictício que é apagado no fim.
# Recusa rodar fora do ambiente de teste.
. "$(dirname "$0")/lib.sh"
exige_env
[ "$(valor AMBIENTE)" = teste ] || morre "só roda com AMBIENTE=teste."
docker exec -i -e SITE="https://$(valor DOMINIO_APP)" -e API="https://$(valor DOMINIO_API)" -e ANON="$(valor ANON_KEY)" \
  zulan-app node --input-type=module - < "$AQUI/auditar-cobranca.mjs"
