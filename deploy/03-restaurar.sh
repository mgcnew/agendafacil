#!/usr/bin/env bash
# Sobe os serviços e carrega uma cópia feita pelo 02-exportar.sh.
#   ./03-restaurar.sh                    usa a última cópia; exige banco vazio
#   ./03-restaurar.sh --zerar            guarda os dados atuais ao lado e recomeça
#   ./03-restaurar.sh [--zerar] <pasta>  usa essa cópia
. "$(dirname "$0")/lib.sh"
exige_env
ZERAR=0; [ "${1:-}" = --zerar ] && { ZERAR=1; shift; }
COPIA=${1:-$AQUI/dumps/ultimo}
[ -f "$COPIA/2-public.sql" ] || morre "não achei uma cópia em $COPIA. Rode ./02-exportar.sh antes."
COPIA=$(cd "$COPIA" && pwd -P)
ORIGEM=$(cat "$COPIA/origem"); AMBIENTE=$(valor AMBIENTE); DADOS=$(valor DADOS_DIR)
case "$AMBIENTE" in teste|producao) ;; *) morre "AMBIENTE precisa ser teste ou producao." ;; esac
[ -n "$DADOS" ] || morre "DADOS_DIR vazio no .env"

passo "Cópia: $(basename "$COPIA") · ambiente: $AMBIENTE · destino: $(valor DOMINIO_APP)"
if [ "$ZERAR" = 1 ]; then
  confirma "O banco e os arquivos atuais DESTA VPS saem de uso (ficam guardados em $DADOS/antigo-*)." zerar
  dc down
  guarda="$DADOS/antigo-$(date +%Y%m%d-%H%M%S)"
  # Os arquivos são dos usuários dos containers, por isso a troca é feita por um.
  docker run --rm -v "$DADOS:/d" --entrypoint sh redis:7-alpine -c \
    'mkdir "/d/$1" && for p in db storage redis evolution; do [ -e "/d/$p" ] && mv "/d/$p" "/d/$1/"; mkdir -p "/d/$p"; done' _ "$(basename "$guarda")"
  ok "dados anteriores em $guarda"
fi

passo "Subindo banco, Auth e Storage"
dc up -d db auth storage
espera_saudavel db auth storage
[ "$(echo "select to_regclass('public.salons') is null" | sql_vps -At)" = t ] || morre "este banco já tem o Zulan. Para recomeçar: ./03-restaurar.sh --zerar"

passo "Carregando os dados"
echo 'create extension if not exists pg_cron with schema pg_catalog; create extension if not exists supabase_vault;' | sql_vps
# Uma transação só: ou entra tudo, ou nada.
{
  cat "$AQUI/sql/antes.sql" "$COPIA/1-auth.sql"
  echo "reset all;"
  sed '1,120s/^CREATE SCHEMA public;$/CREATE SCHEMA IF NOT EXISTS public;/' "$COPIA/2-public.sql"
  echo "reset all;"
  cat "$COPIA/3-extras.sql"
  [ ! -f "$COPIA/4-storage-objetos.sql" ] || cat "$COPIA/4-storage-objetos.sql"
} | sql_vps -1 -o /dev/null
ok "tabelas, funções, regras de acesso e usuários"

passo "Ajustando para a VPS"
export ORIGEM AMBIENTE
PUSH_WEBHOOK_SECRET=$(valor PUSH_WEBHOOK_SECRET); WHATSAPP_WEBHOOK_SECRET=$(valor WHATSAPP_WEBHOOK_SECRET)
URL_ANTIGA="https://$NUVEM_REF.supabase.co"; URL_NOVA="https://$(valor DOMINIO_API)"
export PUSH_WEBHOOK_SECRET WHATSAPP_WEBHOOK_SECRET URL_ANTIGA URL_NOVA
dc exec -T -e ORIGEM -e AMBIENTE -e PUSH_WEBHOOK_SECRET -e WHATSAPP_WEBHOOK_SECRET -e URL_ANTIGA -e URL_NOVA \
  db psql -X -q -1 -o /dev/null -U supabase_admin -h 127.0.0.1 -d postgres < "$AQUI/sql/ajustes.sql"
{
  cat "$(valor REPO_DIR)/supabase/migrations/20261222_functions_base_url.sql"
  echo 'alter function public.functions_base_url() owner to postgres;'
  # Daqui em diante, dono = postgres, como na nuvem (senão o verificar.sh acusa).
  echo 'set role postgres;'
  cat "$(valor REPO_DIR)/supabase/migrations/20261224_tolerancia_atraso.sql"
  cat "$(valor REPO_DIR)/supabase/migrations/20261225_comissoes_e_ao_vivo.sql"
  cat "$(valor REPO_DIR)/supabase/migrations/20261229_fecha_funcoes_visitante.sql"
  cat "$(valor REPO_DIR)/supabase/migrations/20261229_saldo_e_sinal.sql"
  cat "$(valor REPO_DIR)/supabase/migrations/20261230_trocar_horarios.sql"
} | sql_vps -1
echo "notify pgrst, 'reload schema';" | sql_vps
ok "segredos, endereço das fotos e das funções"

passo "Banco da Evolution"
senha=$(valor EVOLUTION_DB_PASSWORD)
[ "$(echo "select count(*) from pg_roles where rolname = 'evolution'" | sql_vps -At)" = 1 ] || echo "create role evolution login password '$senha';" | sql_vps
[ "$(echo "select count(*) from pg_database where datname = 'evolution'" | sql_vps -At)" = 1 ] || echo "create database evolution owner evolution;" | sql_vps
ok "pronto"

if [ -f "$COPIA/storage.tar.gz" ]; then
  passo "Arquivos do Storage (do backup)"
  dc stop storage imgproxy >/dev/null
  docker run --rm -i -v "$DADOS/storage:/s" node:22-bookworm-slim bash -c 'tar -xz --xattrs --xattrs-include="*" -C /s' < "$COPIA/storage.tar.gz"
  dc start storage imgproxy >/dev/null
  ok "restaurados"
fi

passo "Banco pronto. Os jobs automáticos entraram DESLIGADOS."
[ "$ORIGEM" = vps ] || echo "Próximo: ./04-copiar-arquivos.sh"
