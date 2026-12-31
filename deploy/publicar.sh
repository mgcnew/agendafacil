#!/usr/bin/env bash
# Publica a última versão da branch no site e limpa os restos.
#   ./publicar.sh           publica
#   ./publicar.sh --limpar  só limpa
#
# Se a montagem falhar ou passar do tempo, o site continua na versão atual.
. "$(dirname "$0")/lib.sh"
exige_env
MONTADOR=zulan
TEMPO=420        # segundos; o normal é de 1 a 2 minutos
CACHE=6gb        # restos que o montador pode guardar para a próxima ser rápida
VERSOES=3        # versões anteriores guardadas para voltar atrás

# Parado, o montador ainda segura uns 700 MB de memória. A próxima montagem o religa.
desliga_montador() { docker buildx stop "$MONTADOR" >/dev/null 2>&1 || aviso "não consegui desligar o montador"; }

# Só mexe em imagens com o nome zulan-app e no cache do montador do Zulan.
limpa() {
  passo "Limpando"
  local usada em etiqueta id n=0 vistas=" "
  docker buildx prune --builder "$MONTADOR" --max-used-space "$CACHE" -f >/dev/null && ok "restos do montador até $CACHE" || aviso "não consegui limpar o montador"
  usada=$(docker inspect -f '{{.Image}}' "$(dc ps -aq app)") || { aviso "site sem contêiner: não apago versões"; return 0; }
  while IFS='|' read -r em etiqueta id; do
    [ "zulan-app:$etiqueta" != "$(valor APP_IMAGE)" ] && [ "$id" != "$usada" ] || continue
    # Duas etiquetas da mesma versão contam uma vez.
    case "$vistas" in *" $id "*) ;; *) n=$((n + 1)); vistas="$vistas$id " ;; esac
    if [ "$n" -gt "$VERSOES" ]; then docker rmi "zulan-app:$etiqueta" >/dev/null && echo "        apagada: $etiqueta ($em)" || aviso "não apaguei $etiqueta"
    else ok "guardada: zulan-app:$etiqueta"; fi
  done < <(docker images zulan-app --no-trunc --format '{{.CreatedAt}}|{{.Tag}}|{{.ID}}' | grep -v '|<none>|' | sort -r)
}

# Numa função: o git pull pode trocar este arquivo enquanto ele roda.
principal() {
  exec 9>"$AQUI/.publicando"; flock -n 9 || morre "já há uma publicação em andamento."
  trap desliga_montador EXIT
  if [ "${1:-}" = --limpar ]; then limpa; return; fi

  passo "Baixando"
  cd "$AQUI/.."
  local bancos nome antes depois
  git fetch -q
  # Mudança no banco entra antes do site novo, e não por aqui.
  bancos=$(git diff --name-only HEAD '@{u}' -- supabase/migrations)
  [ -z "$bancos" ] || [ "${1:-}" = --banco-aplicado ] || morre "há mudança no banco. Faça um backup, aplique (docs/CONTINUAR-VPS.md, seção 4) e rode ./publicar.sh --banco-aplicado:
$bancos"
  git merge -q --ff-only '@{u}'
  ok "$(git log --oneline -1)"

  passo "Montando"
  nome="antes-$(date +%Y%m%d-%H%M%S)"
  antes=$(docker images -q --no-trunc zulan-app:local)
  # Limite de memória do montador: docs/MIGRACAO-VPS.md.
  timeout -s INT -k 30 "$TEMPO" "$AQUI/dc" build --builder "$MONTADOR" app > /opt/zulan/publicar.log 2>&1 \
    || { tail -5 /opt/zulan/publicar.log; morre "a montagem falhou ou passou de $TEMPO segundos. O site continua na versão atual."; }
  depois=$(docker images -q --no-trunc zulan-app:local)
  if [ "$antes" = "$depois" ]; then ok "o site não mudou: nada a trocar"
  else
    [ -z "$antes" ] || docker tag "$antes" "zulan-app:$nome"
    passo "Trocando"
    if dc up -d --no-deps --wait --wait-timeout 120 app; then ok "no ar. Para voltar: docker tag zulan-app:$nome zulan-app:local && ./dc up -d --no-deps --wait app"
    else
      dc logs --tail 40 app || true
      [ -n "$antes" ] || morre "a versão nova não subiu e não há anterior para voltar."
      docker tag "$antes" zulan-app:local
      dc up -d --no-deps --wait --wait-timeout 120 app || morre "nem a versão nova nem a anterior subiram. Veja: ./dc logs --tail 50 app"
      morre "a versão nova não subiu. Voltei para a anterior."
    fi
  fi
  limpa
}
principal "$@"; exit
