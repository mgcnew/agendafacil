#!/usr/bin/env bash
# Troca a imagem do app; se a nova não subir, volta para a anterior.
# Chamado pelo GitHub Actions: ./atualizar-app.sh <ambiente> <imagem>
. "$(dirname "$0")/lib.sh"
exige_env
[ $# = 2 ] || morre "uso: ./atualizar-app.sh <teste|producao> <imagem>"
# Cada ambiente tem uma imagem com endereços próprios: trocar uma pela outra
# faria o site de teste gravar na produção.
[ "$1" = "$(valor AMBIENTE)" ] || morre "a imagem é de '$1', mas esta VPS está como '$(valor AMBIENTE)'."
imagem_antiga=$(valor APP_IMAGE)
docker image inspect "$imagem_antiga" >/dev/null 2>&1 && docker tag "$imagem_antiga" zulan-app:anterior
grava APP_IMAGE "$2"
dc pull -q app
if dc up -d --no-deps --wait --wait-timeout 120 app; then
  docker image prune -f >/dev/null
  ok "app atualizado"
else
  dc logs --tail 40 app || true
  docker image inspect zulan-app:anterior >/dev/null 2>&1 || morre "a versão nova não subiu e não há anterior para voltar."
  grava APP_IMAGE zulan-app:anterior
  dc up -d --no-deps app
  morre "a versão nova não subiu. Voltei para a anterior."
fi
