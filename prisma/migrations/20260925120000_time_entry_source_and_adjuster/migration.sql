-- Timesheets: where a time entry came from, and who last corrected it.
--
-- Purely additive: four nullable-or-defaulted columns on an existing table,
-- no existing column changes type and no row is rewritten beyond taking the
-- default. Safe to apply ahead of a deploy; roll back by dropping the columns.
--
-- Every existing row takes source = 'web'. That is a fact rather than a guess:
-- until this migration the only writer of time_entries was the browser
-- clock-in action (features/vehicles/Actions/timeEntryActions.ts).

ALTER TABLE "time_entries" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'web';
ALTER TABLE "time_entries" ADD COLUMN IF NOT EXISTS "adjustedById" TEXT;
ALTER TABLE "time_entries" ADD COLUMN IF NOT EXISTS "adjustedByName" TEXT;
ALTER TABLE "time_entries" ADD COLUMN IF NOT EXISTS "adjustedAt" TIMESTAMP(3);

-- A departed user must not take the record of their correction with them.
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_adjustedById_fkey"
    FOREIGN KEY ("adjustedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The three sources the Timesheets page and the CSV know how to label.
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_source_known"
    CHECK ("source" IN ('web', 'app', 'manual'));
