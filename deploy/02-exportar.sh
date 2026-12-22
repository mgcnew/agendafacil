#!/usr/bin/env bash
# Tira uma cópia completa do banco para deploy/dumps/<data>. Só lê a origem.
#   ./02-exportar.sh           do Supabase Cloud
#   ./02-exportar.sh --local   do banco desta VPS (é o que o backup usa)
. "$(dirname "$0")/lib.sh"
exige_env
umask 077
ORIGEM=nuvem; [ "${1:-}" = --local ] && ORIGEM=vps
DESTINO=${DESTINO:-$AQUI/dumps/$(date +%Y%m%d-%H%M%S)-$ORIGEM}

if [ "$ORIGEM" = nuvem ]; then
  # Mesma imagem do banco de destino: o pg_dump nunca fica mais velho que a origem.
  IMG=$(dc config --images | grep -m1 '/postgres:')
  if [ -z "${NUVEM_DB_URL:-}" ]; then
    echo "Cole a conexão do Supabase (Connect > Session pooler), já com a senha."
    echo "Ela não aparece na tela e não fica salva."
    read -rsp "> " NUVEM_DB_URL; echo
  fi
  case "$NUVEM_DB_URL" in *"$NUVEM_REF"*) ;; *) morre "essa conexão não é do projeto $NUVEM_REF." ;; esac
  case "$NUVEM_DB_URL" in *:6543/*) morre "essa é a Transaction pooler (6543). Use a Session pooler (5432)." ;; esac
  export NUVEM_DB_URL
  roda() { docker run --rm -i -e NUVEM_DB_URL --entrypoint sh "$IMG" -c 'c=$1; shift; exec "$c" -d "$NUVEM_DB_URL" "$@"' _ "$@"; }
else
  roda() { local c=$1; shift; dc exec -T db "$c" -U supabase_admin -h 127.0.0.1 -d postgres "$@"; }
fi

passo "Copiando ($ORIGEM)"
mkdir -p "$DESTINO"
echo "$ORIGEM" > "$DESTINO/origem"
roda psql -X -q -v ON_ERROR_STOP=1 < "$AQUI/sql/contagens.sql" > "$DESTINO/contagens.txt"
roda psql -X -q -v ON_ERROR_STOP=1 < "$AQUI/sql/permissoes.sql" | LC_ALL=C sort > "$DESTINO/permissoes.txt"
ok "contagens de $(wc -l < "$DESTINO/contagens.txt") tabelas"
# Só usuários e identidades: sessões não sobrevivem à troca do segredo do JWT.
roda pg_dump --data-only --table=auth.users --table=auth.identities > "$DESTINO/1-auth.sql"
ok "usuários (as senhas continuam valendo)"
roda pg_dump --schema=public > "$DESTINO/2-public.sql"
ok "schema public"
roda psql -X -q -v ON_ERROR_STOP=1 < "$AQUI/sql/exportar-extras.sql" > "$DESTINO/3-extras.sql"
ok "jobs, gatilhos, políticas e buckets"
roda psql -X -q -At -F $'\t' -v ON_ERROR_STOP=1 -c "select bucket_id, name, coalesce(metadata->>'mimetype', 'application/octet-stream') from storage.objects order by 1, 2" > "$DESTINO/storage.tsv"
ok "lista de $(wc -l < "$DESTINO/storage.tsv") arquivos"
[ "$ORIGEM" = nuvem ] || roda pg_dump --data-only --table=storage.objects > "$DESTINO/4-storage-objetos.sql"

for f in 1-auth.sql 2-public.sql; do
  grep -q 'PostgreSQL database dump complete' "$DESTINO/$f" || morre "$f saiu incompleto."
done
ln -sfn "$(basename "$DESTINO")" "$(dirname "$DESTINO")/ultimo"
passo "Pronto: $DESTINO ($(du -sh "$DESTINO" | cut -f1))"
echo "Tem dados reais de clientes. Não tire desta máquina sem necessidade."
