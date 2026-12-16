#!/usr/bin/env bash
# 매일 밤 DB와 첨부 폴더를 백업합니다. (cron 예: 30 2 * * * /opt/it-operations-center/current/deploy/backup.sh)
set -euo pipefail

BACKUP_DIR=/var/backups/it-operations-center
KEEP_DAYS=30
STAMP="$(date +%Y%m%d-%H%M)"

set -a
# shellcheck disable=SC1091
source /etc/it-operations-center.env
set +a

mkdir -p "$BACKUP_DIR"
pg_dump --format=custom --file="$BACKUP_DIR/db-$STAMP.dump" "$DATABASE_URL"
tar -czf "$BACKUP_DIR/uploads-$STAMP.tar.gz" -C "$(dirname "$UPLOAD_DIR")" "$(basename "$UPLOAD_DIR")"
find "$BACKUP_DIR" -type f -mtime +"$KEEP_DAYS" -delete
echo "백업 완료: $BACKUP_DIR (db-$STAMP.dump, uploads-$STAMP.tar.gz)"
