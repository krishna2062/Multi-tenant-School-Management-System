#!/usr/bin/env bash
set -euo pipefail

# Safe PostgreSQL restore verification script (for isolated staging/test DBs ONLY).
# Usage: TARGET_DATABASE_URL="postgresql://...staging..." ./scripts/db-restore-verify.sh backups/sms_backup_YYYYMMDDTHHMMSSZ.dump

DUMP_FILE="${1:-}"
if [[ -z "$DUMP_FILE" || ! -f "$DUMP_FILE" ]]; then
  echo "ERROR: Provide an existing .dump backup file path." >&2
  exit 1
fi
if [[ -z "${TARGET_DATABASE_URL:-}" ]]; then
  echo "ERROR: TARGET_DATABASE_URL is required (must point to an isolated test/staging database)." >&2
  exit 1
fi
if [[ "${DATABASE_URL:-}" != "" && "${TARGET_DATABASE_URL}" == "${DATABASE_URL}" ]]; then
  echo "REFUSED: TARGET_DATABASE_URL matches DATABASE_URL. Restoring into production/live DB is blocked." >&2
  exit 1
fi

command -v pg_restore >/dev/null 2>&1 || { echo "ERROR: pg_restore is not installed." >&2; exit 1; }
command -v psql >/dev/null 2>&1 || { echo "ERROR: psql is not installed." >&2; exit 1; }

if [[ -f "${DUMP_FILE}.sha256" ]]; then
  echo "Verifying SHA-256 checksum..."
  sha256sum -c "${DUMP_FILE}.sha256"
fi

echo "Restoring dump into isolated target database..."
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$TARGET_DATABASE_URL" "$DUMP_FILE"

echo "Verifying restored table counts..."
psql "$TARGET_DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "SELECT table_name, (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text::int AS row_count FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;"

echo "Restore verification completed."
