# Funções comuns dos scripts. Não rode direto.
set -euo pipefail
AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ENV_ARQ="$AQUI/.env"

# Versão do compose oficial do Supabase. É a que traz o Auth v2.200.0, o mesmo
# da nuvem em 22/12/2026. Atualizar: docs/MIGRACAO-VPS.md, "Manutenção".
SUPABASE_COMMIT=9a003b4ac08434d9b2cdce9d024ebf3785f653ca
NUVEM_REF=lllibsgqpvgmpurzmram

ok()    { printf '  \033[32mok\033[0m    %s\n' "$*"; }
aviso() { printf '  \033[33maviso\033[0m %s\n' "$*"; }
passo() { printf '\n\033[1m%s\033[0m\n' "$*"; }
morre() { printf '\n\033[31mERRO:\033[0m %s\n' "$*" >&2; exit 1; }

# Lê uma variável do .env sem executar o arquivo.
valor() {
  local v
  v=$(grep -m1 "^$1=" "$ENV_ARQ" | cut -d= -f2- || true)
  v=${v%$'\r'}
  case "$v" in \'*\') v=${v#\'}; v=${v%\'} ;; \"*\") v=${v#\"}; v=${v%\"} ;; esac
  printf '%s' "$v"
}

# Grava uma variável no .env (valor sem quebra de linha).
grava() {
  local tmp; tmp=$(mktemp "$AQUI/.env.XXXXXX")
  K="$1" V="$2" awk 'BEGIN{k=ENVIRON["K"]} index($0,k"=")==1 && !f {print k"="ENVIRON["V"]; f=1; next} {print} END{if(!f) print k"="ENVIRON["V"]}' "$ENV_ARQ" > "$tmp"
  chmod 600 "$tmp"; mv "$tmp" "$ENV_ARQ"
}

exige_env() { [ -f "$ENV_ARQ" ] || morre "falta o deploy/.env. Rode ./01-preparar.sh primeiro."; }

dc() {
  local sb; sb=$(valor SUPABASE_DIR)
  # PROXY_EXTERNO=1: outro sistema é dono das portas 80/443 desta VPS.
  local extra=(); [ "$(valor PROXY_EXTERNO)" != 1 ] || extra=(-f "$AQUI/docker-compose.externo.yml")
  docker compose --project-name zulan --env-file "$ENV_ARQ" \
    -f "$sb/docker/docker-compose.yml" -f "$AQUI/docker-compose.zulan.yml" "${extra[@]}" "$@"
}

# psql no banco da VPS, como superusuário. O SQL entra pela entrada padrão.
sql_vps() { dc exec -T db psql -X -q -U supabase_admin -h 127.0.0.1 -d "${BANCO:-postgres}" -v ON_ERROR_STOP=1 "$@"; }

confirma() {
  local r; printf '\n%s\nDigite "%s" para continuar: ' "$1" "$2"
  read -r r; [ "$r" = "$2" ] || morre "cancelado, nada foi feito."
}

espera_saudavel() {
  local s i
  for s in "$@"; do
    for i in $(seq 1 60); do
      [ "$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$(dc ps -aq "$s")" 2>/dev/null)" = healthy ] && { ok "$s no ar"; continue 2; }
      sleep 5
    done
    morre "$s não ficou saudável em 5 minutos. Veja: ./dc logs --tail 50 $s"
  done
}
