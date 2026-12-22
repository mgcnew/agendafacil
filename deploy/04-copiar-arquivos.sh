#!/usr/bin/env bash
# Copia logos e galeria do Supabase Cloud. Pode repetir: sobrescreve.
. "$(dirname "$0")/lib.sh"
exige_env
LISTA="$AQUI/dumps/ultimo/storage.tsv"
[ -f "$LISTA" ] || morre "falta $LISTA. Rode ./02-exportar.sh antes."
passo "Copiando $(wc -l < "$LISTA") arquivos"
CHAVE=$(valor SERVICE_ROLE_KEY) ORIGEM_URL="https://$NUVEM_REF.supabase.co" DESTINO_URL=http://storage:5000
export CHAVE ORIGEM_URL DESTINO_URL
docker run --rm --network zulan_default -e CHAVE -e ORIGEM_URL -e DESTINO_URL \
  -v "$(readlink -f "$LISTA"):/lista.tsv:ro" -v "$AQUI/copiar-arquivos.mjs:/c.mjs:ro" node:22-bookworm-slim node /c.mjs
echo "Próximo: ./dc build app && ./dc up -d && ./verificar.sh"
