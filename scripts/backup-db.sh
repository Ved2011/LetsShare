#!/usr/bin/env bash
set -euo pipefail

# Usage: ./scripts/backup-db.sh [backup-directory]
BACKUP_DIR="${1:-./backups}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/letsshare-$STAMP.sql.gz"

: "${PGDATABASE:?Set PGDATABASE before running the backup}"
pg_dump --no-owner --no-privileges "$PGDATABASE" | gzip -9 > "$FILE"
find "$BACKUP_DIR" -type f -name 'letsshare-*.sql.gz' -mtime +14 -delete
echo "Created $FILE"
