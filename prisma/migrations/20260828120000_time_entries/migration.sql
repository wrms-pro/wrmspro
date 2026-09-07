-- Labour time tracking.
--
-- Purely additive: one new table, no existing column or row is touched, so
-- this is safe to apply ahead of a deploy and safe to roll back by dropping
-- the table.
--
-- NOT YET EXECUTED against any database -- see docs/operations/deploying-phase-1.md.

-- CreateTable
CREATE TABLE "time_entries" (
    "id" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,
    "billableMinutes" INTEGER,
    "note" TEXT,
    "serviceRecordId" TEXT NOT NULL,
    "technicianId" TEXT,
    "technicianName" TEXT,
    "organizationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "time_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "time_entries_serviceRecordId_startedAt_idx" ON "time_entries"("serviceRecordId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "time_entries_technicianId_startedAt_idx" ON "time_entries"("technicianId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "time_entries_organizationId_startedAt_idx" ON "time_entries"("organizationId", "startedAt" DESC);

-- AddForeignKey
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_serviceRecordId_fkey" FOREIGN KEY ("serviceRecordId") REFERENCES "service_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "technicians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One running clock per technician, enforced by the database.
--
-- This is the point of the whole table. Two tablets, or one double-tapped
-- button, must not be able to open two concurrent entries for the same person:
-- their day would then bill twice over, and nothing downstream would notice.
--
-- A partial unique index does it in one statement, and it holds under
-- concurrency in a way a read-then-write check in application code cannot.
-- Prisma's schema language cannot express `WHERE`, so it lives here; it is
-- invisible to `prisma migrate diff`, which is why the accompanying test
-- asserts this file still contains it.
CREATE UNIQUE INDEX "time_entries_one_open_per_technician"
    ON "time_entries"("technicianId")
    WHERE "endedAt" IS NULL AND "technicianId" IS NOT NULL;

-- An entry cannot end before it began.
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_ends_after_start"
    CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");

-- Billable minutes are a quantity, never negative.
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_billable_non_negative"
    CHECK ("billableMinutes" IS NULL OR "billableMinutes" >= 0);
