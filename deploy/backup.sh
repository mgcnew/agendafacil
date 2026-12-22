#!/usr/bin/env bash
# Backup diário: banco + arquivos, no mesmo formato que o 03-restaurar.sh lê.
# Agendar (crontab -e):  30 4 * * * /caminho/deploy/backup.sh >> /opt/zulan/backup.log 2>&1
. "$(dirname "$0")/lib.sh"
exige_env
umask 077
DIAS=${DIAS:-7}
PASTA="$AQUI/backups"; NOME="zulan-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$PASTA"
export DESTINO="$PASTA/$NOME"
"$AQUI/02-exportar.sh" --local
docker run --rm -v "$(valor DADOS_DIR)/storage:/s:ro" node:22-bookworm-slim \
  bash -c 'tar -cz --xattrs --xattrs-include="*" -C /s .' > "$DESTINO/storage.tar.gz"
gzip -t "$DESTINO/storage.tar.gz" || morre "o pacote dos arquivos saiu corrompido."
tar -C "$PASTA" -czf "$PASTA/$NOME.tar.gz" "$NOME"
# Só apaga pastas e pacotes que este script criou.
rm -rf "${PASTA:?}/$NOME"; rm -f "$PASTA/ultimo"
find "$PASTA" -maxdepth 1 -type f -name 'zulan-????????-??????.tar.gz' -mtime "+$DIAS" -delete
ok "$PASTA/$NOME.tar.gz ($(du -h "$PASTA/$NOME.tar.gz" | cut -f1))"

RCLONE_DESTINO=$(valor RCLONE_DESTINO)
[ -n "$RCLONE_DESTINO" ] || morre "backup feito, mas SÓ NESTA VPS. Se o disco falhar, ele vai junto. Configure RCLONE_DESTINO."
command -v rclone >/dev/null || morre "rclone não está instalado: o backup não saiu da VPS."
rclone copy "$PASTA/$NOME.tar.gz" "$RCLONE_DESTINO/"
rclone lsf "$RCLONE_DESTINO/" | grep -qx "$NOME.tar.gz" || morre "o backup não apareceu em $RCLONE_DESTINO."
ok "cópia em $RCLONE_DESTINO"
