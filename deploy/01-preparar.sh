#!/usr/bin/env bash
# Baixa o compose oficial do Supabase e cria o .env com os segredos gerados.
# Pode rodar de novo: nunca troca um .env que já existe.
. "$(dirname "$0")/lib.sh"
RAIZ=${RAIZ:-/opt/zulan}
mkdir -p "$RAIZ" 2>/dev/null && [ -w "$RAIZ" ] || morre "sem permissão em $RAIZ. Rode: sudo mkdir -p $RAIZ && sudo chown \$USER $RAIZ"

passo "Supabase oficial (versão fixada)"
SB="$RAIZ/supabase"
if [ ! -d "$SB/.git" ]; then
  git init -q "$SB"
  git -C "$SB" remote add origin https://github.com/supabase/supabase.git
  git -C "$SB" sparse-checkout set docker
fi
if [ "$(git -C "$SB" rev-parse -q --verify HEAD || true)" != "$SUPABASE_COMMIT" ]; then
  git -C "$SB" fetch -q --depth 1 --filter=blob:none origin "$SUPABASE_COMMIT"
  git -C "$SB" checkout -q "$SUPABASE_COMMIT"
fi
[ -f "$SB/docker/docker-compose.yml" ] || morre "o clone do Supabase veio sem a pasta docker."
ok "$SB"

passo "Pastas de dados"
mkdir -p "$RAIZ"/dados/{db,storage,redis,caddy,evolution}
ok "$RAIZ/dados"

passo "Arquivo .env"
if [ -f "$ENV_ARQ" ]; then
  ok "já existe, mantive como está"
else
  umask 077
  cp "$AQUI/.env.example" "$ENV_ARQ"
  # Gerador oficial: senha do banco, JWT, anon e service_role. A saída traz os
  # segredos, por isso não vai para a tela.
  (cd "$AQUI" && sh "$SB/docker/utils/generate-keys.sh" --update-env >/dev/null)
  rm -f "$AQUI/.env.old"
  for k in EVOLUTION_API_KEY EVOLUTION_DB_PASSWORD WHATSAPP_INBOUND_SECRET WHATSAPP_WEBHOOK_SECRET PUSH_WEBHOOK_SECRET; do
    grava $k "$(openssl rand -hex 24)"
  done
  grava REPO_DIR "$(cd "$AQUI/.." && pwd)"
  grava DADOS_DIR "$RAIZ/dados"
  grava SUPABASE_DIR "$SB"
  ok "criado, com os segredos gerados"
fi
for k in POSTGRES_PASSWORD JWT_SECRET ANON_KEY SERVICE_ROLE_KEY EVOLUTION_API_KEY REPO_DIR; do
  [ -n "$(valor $k)" ] || morre "$k ficou vazio no .env"
done
dc config -q && ok "compose válido"

passo "Agora preencha a parte PREENCHER de deploy/.env e rode ./00-checar.sh"
