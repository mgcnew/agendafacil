#!/usr/bin/env bash
# Diz se a VPS está pronta. Só olha: não instala nem muda nada.
. "$(dirname "$0")/lib.sh"
falhas=0
ruim() { printf '  \033[31mfalta\033[0m %s\n' "$*"; falhas=$((falhas + 1)); }

passo "Máquina"
cpu=$(nproc); ram=$(awk '/MemTotal/{printf "%d", $2/1024/1024 + 0.5}' /proc/meminfo)
livre=$(df -BG --output=avail "$AQUI" | tail -1 | tr -dc 0-9)
if [ "$cpu" -ge 4 ]; then ok "$cpu vCPU"; else aviso "$cpu vCPU (recomendado: 4)"; fi
if [ "$ram" -ge 8 ]; then ok "$ram GB de RAM"; elif [ "$ram" -ge 4 ]; then aviso "$ram GB de RAM (recomendado: 8). Gere a imagem pelo GitHub Actions, não aqui"; else ruim "RAM: $ram GB é pouco, mínimo 4"; fi
if [ "$livre" -ge 40 ]; then ok "$livre GB livres"; elif [ "$livre" -ge 20 ]; then aviso "$livre GB livres (recomendado: 40)"; else ruim "disco: $livre GB livres, mínimo 20"; fi

passo "Programas"
for p in git curl openssl awk ss; do if command -v $p >/dev/null; then ok "$p"; else ruim "$p"; fi; done
if docker info >/dev/null 2>&1; then
  ok "docker $(docker version -f '{{.Server.Version}}')"
  v=$(docker compose version --short 2>/dev/null | tr -d v || true)
  if [ -n "$v" ] && [ "$(printf '%s\n2.24.0\n' "$v" | sort -V | head -1)" = 2.24.0 ]; then ok "docker compose $v"; else ruim "docker compose 2.24 ou mais novo (tem: ${v:-nenhum})"; fi
  outros=$(docker ps -a --format '{{.Names}} {{.Label "com.docker.compose.project"}}' | awk '$2!="zulan" && $1 ~ /^(supabase-|zulan-|realtime-dev)/{print $1}')
  if [ -n "$outros" ]; then ruim "nomes de container já usados por outro projeto: $(echo $outros)"; else ok "nenhum container com nome repetido"; fi
else
  ruim "docker instalado e acessível por este usuário (instalar: https://docs.docker.com/engine/install/)"
fi

passo "Portas"
for porta in 80 443; do
  if [ -f "$ENV_ARQ" ] && [ "$(valor PROXY_EXTERNO)" = 1 ]; then ok "$porta (fica com o outro sistema)"
  elif docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null | grep -q "^zulan-caddy .*:$porta->"; then ok "$porta (do próprio Zulan)"
  elif ss -Hltn "sport = :$porta" | grep -q .; then ruim "porta $porta está ocupada. Veja \"Já tem outro site\" em docs/MIGRACAO-VPS.md"
  else ok "$porta livre"; fi
done
for porta in 8000 8081; do
  if ss -Hltn "sport = :$porta" | grep -q . && ! docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null | grep -qE "^(supabase-envoy|zulan-evolution) .*:$porta->"; then ruim "porta local $porta está ocupada"; else ok "$porta"; fi
done

if [ -f "$ENV_ARQ" ]; then
  passo "Domínios (precisam apontar para esta máquina)"
  meu=$(curl -4 -fsS -m 10 https://api.ipify.org || true)
  for d in "$(valor DOMINIO_APP)" "$(valor DOMINIO_API)" "$(valor DOMINIO_REDIR)"; do
    [ -n "$d" ] || continue
    ip=$(getent ahostsv4 "$d" | awk 'NR==1{print $1}' || true)
    if [ -n "$ip" ] && [ "$ip" = "$meu" ]; then ok "$d -> $ip"; else aviso "$d aponta para ${ip:-lugar nenhum}; esta máquina é ${meu:-?}"; fi
  done
  passo "Campos do .env"
  for k in ACME_EMAIL SMTP_PASS FIREBASE_SERVICE_ACCOUNT_JSON NEXT_PUBLIC_FIREBASE_API_KEY NEXT_PUBLIC_FIREBASE_PROJECT_ID ASAAS_API_KEY ASAAS_WEBHOOK_TOKEN; do
    if [ -n "$(valor $k)" ]; then ok "$k"; else aviso "$k está vazio"; fi
  done
  if grep -E '^(ASAAS|SMTP|OPENAI|DEEPSEEK|FIREBASE)[A-Z_]*=[^'"'"']*[$]' "$ENV_ARQ" >/dev/null; then ruim "há um valor com \$ sem aspas simples no .env (a chave do Asaas é assim)"; fi
  if [ "$(valor AMBIENTE)" = teste ] && ! valor ASAAS_BASE_URL | grep -q sandbox; then ruim "AMBIENTE=teste com o Asaas de produção: use o sandbox"; fi
  if [ "$(valor AMBIENTE)" = producao ] && valor ASAAS_BASE_URL | grep -q sandbox; then aviso "AMBIENTE=producao com o Asaas de sandbox: ninguém pode assinar até rodar ./ligar-asaas.sh"; fi
fi

if [ "$falhas" -gt 0 ]; then morre "$falhas item(ns) para resolver antes de seguir."; fi
passo "Tudo certo para seguir."
