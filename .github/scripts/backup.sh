#!/usr/bin/env bash
# Dump the live database, prove the dump restores, then encrypt it.
# Needs: SOURCE_URL, RESTORE_URL (an EMPTY throwaway database), BACKUP_PASSPHRASE, OUT_DIR.
# The repository is public, so this never prints row data.
set -euo pipefail
: "${SOURCE_URL:?SOURCE_URL is not set}" "${RESTORE_URL:?}" "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is not set}" "${OUT_DIR:?}"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$OUT_DIR"
dump="$work/nexora.dump"

echo "Dumping..."
pg_dump "$SOURCE_URL" -Fc -Z 9 --no-owner --no-privileges -f "$dump"

echo "Restore test..."
# Aiven's own helper extension does not exist elsewhere and holds none of your data.
pg_restore -l "$dump" | grep -v aiven_extras > "$work/list"
if ! pg_restore -d "$RESTORE_URL" --no-owner --no-privileges --exit-on-error -L "$work/list" "$dump" >"$work/restore.log" 2>&1; then
    echo "RESTORE TEST FAILED. First error line (details hidden, logs are public):"
    grep -m1 -o 'pg_restore: error: could not execute query: ERROR: [^"(]*' "$work/restore.log" || echo "(no summary available)"
    exit 1
fi

count() { psql "$1" -tAc "$2"; }
tables_sql="SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'"
src_tables=$(count "$SOURCE_URL" "$tables_sql")
new_tables=$(count "$RESTORE_URL" "$tables_sql")
users=$(count "$RESTORE_URL" "SELECT count(*) FROM users")
echo "Tables: live=$src_tables restored=$new_tables"
[ "$src_tables" = "$new_tables" ] || { echo "Table count differs"; exit 1; }
[ "$users" -gt 0 ] || { echo "Restored users table is empty"; exit 1; }

file="$OUT_DIR/nexora_$(date -u +%Y-%m-%d_%H%M).dump.gpg"
printf '%s' "$BACKUP_PASSPHRASE" | gpg --batch --yes --pinentry-mode loopback --passphrase-fd 0 --symmetric --cipher-algo AES256 -o "$file" "$dump"
echo "Backup verified and encrypted: $(basename "$file") ($(du -h "$file" | cut -f1))"
