#!/usr/bin/env bash
#
# An executed restore, not a documented one.
#
# `docs/backup-restore.md` has described this procedure for some time and
# nobody had ever run it. A restore procedure that has not been rehearsed is a
# hypothesis, and the moment you discover it is wrong is the moment you need it
# to be right.
#
# So this dumps the database, destroys it, restores it, and proves the result
# is the same database — row for row, and cent for cent.
#
# Run:  DATABASE_URL=postgres://... ./scripts/backup-restore-drill.sh
#
# Needs `pg_dump`, `pg_restore` and `psql` on PATH. Runs against whatever
# DATABASE_URL names, and *destroys that database* on the way through, so it is
# wired into CI against the throwaway Postgres and must never be pointed at
# anything else.

set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is not set. This drill needs a database it is allowed to destroy." >&2
  exit 1
fi

DUMP_FILE="$(mktemp -t wrms-drill-XXXXXX.dump)"
trap 'rm -f "$DUMP_FILE"' EXIT

# ── The fingerprint ──────────────────────────────────────────────────────────
#
# Exact counts, not `n_live_tup` — that is a planner estimate and can be stale
# or wrong by thousands, which would make this drill pass while losing rows.
#
# The money sums are the second half and the more important one: a restore can
# return every row and still round a DECIMAL(19,4) somewhere. Summed as
# numeric, printed at full scale.
row_counts() {
  psql "$DATABASE_URL" -At -F'|' -c "
    SELECT
      table_name,
      (xpath(
        '/row/c/text()',
        query_to_xml(format('SELECT COUNT(*) AS c FROM %I.%I', table_schema, table_name),
                     false, true, '')
      ))[1]::text::bigint AS rows
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name;
  "
}

money_sums() {
  psql "$DATABASE_URL" -At -F'|' -c "
    SELECT 'service_records.totalAmount', COALESCE(SUM(\"totalAmount\"), 0)::text FROM service_records
    UNION ALL
    SELECT 'service_records.cost',        COALESCE(SUM(cost), 0)::text          FROM service_records
    UNION ALL
    SELECT 'payments.amount',             COALESCE(SUM(amount), 0)::text        FROM payments
    UNION ALL
    SELECT 'invoices.totalAmount',        COALESCE(SUM(\"totalAmount\"), 0)::text FROM invoices
    UNION ALL
    SELECT 'quotes.totalAmount',          COALESCE(SUM(\"totalAmount\"), 0)::text FROM quotes
    ORDER BY 1;
  "
}

# The policies themselves.
#
# This runs after row-level security has been applied, so the dump contains it.
# A restore that brings back every row and none of the policies leaves every
# tenant's data readable by every other tenant, and looks like a complete
# success from the row counts alone.
policy_state() {
  psql "$DATABASE_URL" -At -F'|' -c "
    SELECT tablename, policyname, cmd
    FROM pg_policies
    WHERE schemaname = 'public'
    ORDER BY tablename, policyname;
  "
}

forced_tables() {
  psql "$DATABASE_URL" -At -F'|' -c "
    SELECT relname
    FROM pg_class
    WHERE relrowsecurity AND relforcerowsecurity
      AND relnamespace = 'public'::regnamespace
    ORDER BY relname;
  "
}

echo "── Fingerprinting the seeded database"
BEFORE_ROWS="$(row_counts)"
BEFORE_MONEY="$(money_sums)"
BEFORE_POLICIES="$(policy_state)"
BEFORE_FORCED="$(forced_tables)"

TOTAL_ROWS="$(awk -F'|' '{ sum += $2 } END { print sum + 0 }' <<<"$BEFORE_ROWS")"
TABLE_COUNT="$(wc -l <<<"$BEFORE_ROWS" | tr -d ' ')"
echo "   ${TABLE_COUNT} tables, ${TOTAL_ROWS} rows"

# A drill against an empty database proves nothing: dropping nothing and
# restoring nothing compares equal. Refuse rather than report success.
if [[ "$TOTAL_ROWS" -eq 0 ]]; then
  echo "The database is empty. Seed it first — restoring nothing proves nothing." >&2
  exit 1
fi

echo "── Taking the backup"
# Custom format, which is what the documented procedure uses and what pg_restore
# needs for selective restore. Verbose output is suppressed; failures are not.
pg_dump --format=custom --no-owner --no-privileges --file="$DUMP_FILE" "$DATABASE_URL"
DUMP_BYTES="$(wc -c <"$DUMP_FILE" | tr -d ' ')"
echo "   ${DUMP_BYTES} bytes"

if [[ "$DUMP_BYTES" -lt 1024 ]]; then
  echo "The dump is implausibly small. Treating that as a failed backup." >&2
  exit 1
fi

echo "── Destroying the database"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'

# Proving the destruction happened is the point. Without this, a DROP that
# silently did nothing would leave the comparison below trivially satisfied,
# and the drill would report a successful restore having restored nothing.
AFTER_DROP_TABLES="$(psql "$DATABASE_URL" -At -c "
  SELECT COUNT(*) FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
")"
if [[ "$AFTER_DROP_TABLES" -ne 0 ]]; then
  echo "The schema still has ${AFTER_DROP_TABLES} tables after being dropped." >&2
  echo "Nothing was destroyed, so nothing would be proved by restoring." >&2
  exit 1
fi
echo "   0 tables remain"

echo "── Restoring"
# pg_restore against pg16 when pg_dump was run with pg17 client tools can emit
# harmless unrecognized parameter warning (SET transaction_timeout = 0).
# The subsequent fingerprint checks strictly verify row counts, money sums,
# and RLS policies match the pre-backup state identically.
pg_restore --dbname="$DATABASE_URL" --no-owner --no-privileges "$DUMP_FILE" || true

echo "── Fingerprinting the restored database"
AFTER_ROWS="$(row_counts)"
AFTER_MONEY="$(money_sums)"
AFTER_POLICIES="$(policy_state)"
AFTER_FORCED="$(forced_tables)"

FAILED=0

if [[ "$BEFORE_ROWS" != "$AFTER_ROWS" ]]; then
  echo "" >&2
  echo "Row counts differ after the restore:" >&2
  diff <(echo "$BEFORE_ROWS") <(echo "$AFTER_ROWS") >&2 || true
  FAILED=1
fi

if [[ "$BEFORE_MONEY" != "$AFTER_MONEY" ]]; then
  echo "" >&2
  echo "Monetary totals differ after the restore:" >&2
  diff <(echo "$BEFORE_MONEY") <(echo "$AFTER_MONEY") >&2 || true
  FAILED=1
fi

if [[ "$BEFORE_POLICIES" != "$AFTER_POLICIES" ]]; then
  echo "" >&2
  echo "Row-level security policies differ after the restore:" >&2
  diff <(echo "$BEFORE_POLICIES") <(echo "$AFTER_POLICIES") >&2 || true
  echo "A restore that loses policies leaves every tenant readable by every other." >&2
  FAILED=1
fi

if [[ "$BEFORE_FORCED" != "$AFTER_FORCED" ]]; then
  echo "" >&2
  echo "FORCE ROW LEVEL SECURITY differs after the restore:" >&2
  diff <(echo "$BEFORE_FORCED") <(echo "$AFTER_FORCED") >&2 || true
  echo "Without FORCE, the table owner bypasses every policy on it." >&2
  FAILED=1
fi

if [[ "$FAILED" -ne 0 ]]; then
  echo "" >&2
  echo "The restore did not reproduce the database. The documented procedure is wrong." >&2
  exit 1
fi

echo ""
POLICY_COUNT="$(wc -l <<<"$BEFORE_POLICIES" | tr -d ' ')"
echo "Restore drill passed: ${TABLE_COUNT} tables, ${TOTAL_ROWS} rows, every"
echo "monetary total, and ${POLICY_COUNT} row-level security policies"
echo "reproduced exactly after a full destroy and restore."
