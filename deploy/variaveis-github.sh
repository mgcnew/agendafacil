#!/usr/bin/env bash
# Mostra as Variables para colar no GitHub. Nenhuma é segredo: todas já vão
# para o navegador de quem abre o site.
. "$(dirname "$0")/lib.sh"
exige_env
echo "Settings > Environments > $(valor AMBIENTE) > Environment variables"; echo
echo "DEPLOY_DIR=$AQUI"
echo "NEXT_PUBLIC_SUPABASE_URL=https://$(valor DOMINIO_API)"
echo "NEXT_PUBLIC_SUPABASE_ANON_KEY=$(valor ANON_KEY)"
echo "NEXT_PUBLIC_SITE_URL=https://$(valor DOMINIO_APP)"
for k in API_KEY APP_ID AUTH_DOMAIN MESSAGING_SENDER_ID PROJECT_ID STORAGE_BUCKET VAPID_KEY; do
  echo "NEXT_PUBLIC_FIREBASE_$k=$(valor NEXT_PUBLIC_FIREBASE_$k)"
done
