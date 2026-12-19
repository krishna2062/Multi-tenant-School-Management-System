#!/usr/bin/env bash
set -euo pipefail

# Non-destructive PostgreSQL backup script.
# Usage: DATABASE_URL="postgresql://..." ./scripts/db-backup.sh [output_dir]

OUT_DIR="${1:-./backups}"
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL environment variable is required." >&2
  exit 1
fi

command -v pg_dump >/dev/null 2>&1 || { echo "ERROR: pg_dump is not installed." >&2; exit 1; }
mkdir -p "$OUT_DIR"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_FILE="${OUT_DIR}/sms_backup_${STAMP}.dump"
SUM_FILE="${DUMP_FILE}.sha256"

echo "Creating compressed PostgreSQL backup at ${DUMP_FILE}..."
pg_dump --format=custom --no-owner --no-privileges --file="$DUMP_FILE" "$DATABASE_URL"
sha256sum "$DUMP_FILE" > "$SUM_FILE"

echo "Backup completed."
echo "File: ${DUMP_FILE}"
echo "Checksum: ${SUM_FILE}"
ls -lh "$DUMP_FILE"
