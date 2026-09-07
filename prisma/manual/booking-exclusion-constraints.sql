-- Double-booking prevention -- PROPOSED, NOT A MIGRATION.
--
-- Deliberately NOT under prisma/migrations: `migrate deploy` must not apply it
-- automatically. Two reasons, and the second is the important one.
--
-- 1. It fails on any database that already contains overlapping bookings, and
--    nothing has ever prevented them. The demo seed alone contains one.
--
-- 2. ⚠️  IT MAY BE THE WRONG DESIGN. Answer this first:
--
--    Does ServiceRecord.startDateTime..endDateTime mean the technician is
--    OCCUPIED for that whole range, or is it the SPAN a job runs across?
--
--    The seed answers "span": technician[2] has a CAT 745 rebuild booked
--    Mon 07:00 -> Wed 16:00, and separately a job on Wed 13:00 -> 15:30 that
--    sits entirely inside it. As a comment in the seed says, the rebuild is
--    "multi-day" -- three working days, not seventy-two continuous hours.
--
--    If span is the real meaning, these constraints are wrong: every
--    multi-day job would collide with everything else that technician does
--    all week, and the workshop could not book them at all.
--
--    Occupancy is what TimeEntry records. A durable fix probably constrains
--    that instead, or adds an explicit per-day booking, rather than
--    constraining a planning span. That is a product decision about what a
--    booking means, not something to settle in SQL.
--
-- ⚠️  DO NOT APPLY THIS BLIND. It will FAIL on any database that already
-- contains overlapping bookings, and the application does not currently
-- prevent them -- so it very likely does. Run the detection query at the
-- bottom of this file first and resolve what it finds.
--
-- This is the authoritative half of the control. The checks in
-- src/lib/booking-conflicts.ts are advisory: two requests arriving together
-- both read a clear diary and both write. Only the database can refuse the
-- second one.
--
-- Deliberately kept as a separate migration from anything additive, so the
-- rest of a deploy is not blocked behind a data-cleanup exercise.
--
-- NOT YET EXECUTED against any database.

-- btree_gist lets an exclusion constraint mix an equality test (same
-- technician) with a range overlap test. Postgres cannot express that
-- combination without it.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- One technician cannot be on two jobs at once.
--
-- The range is half-open, '[)', so a job ending at 12:00 and one starting at
-- 12:00 do not collide -- back-to-back is the normal shape of a diary, and
-- treating it as a clash would reject an ordinary day.
--
-- WHERE excludes rows that cannot collide: unscheduled jobs, unassigned jobs,
-- and cancelled ones. A cancelled booking must not hold a slot.
ALTER TABLE "service_records"
    ADD CONSTRAINT "service_records_no_technician_double_booking"
    EXCLUDE USING gist (
        "technicianId" WITH =,
        tsrange("startDateTime", "endDateTime", '[)') WITH &&
    )
    WHERE (
        "technicianId" IS NOT NULL
        AND "startDateTime" IS NOT NULL
        AND "endDateTime" IS NOT NULL
        AND "endDateTime" > "startDateTime"
        AND "status" <> 'cancelled'
    );

-- The same for a physical bay: two cars cannot be on one lift.
ALTER TABLE "service_records"
    ADD CONSTRAINT "service_records_no_bay_double_booking"
    EXCLUDE USING gist (
        "workBayId" WITH =,
        tsrange("startDateTime", "endDateTime", '[)') WITH &&
    )
    WHERE (
        "workBayId" IS NOT NULL
        AND "startDateTime" IS NOT NULL
        AND "endDateTime" IS NOT NULL
        AND "endDateTime" > "startDateTime"
        AND "status" <> 'cancelled'
    );

-- ---------------------------------------------------------------------------
-- Run this FIRST, on production, and resolve every row it returns.
--
-- An exclusion constraint validates immediately and has no NOT VALID form, so
-- unlike a foreign key it cannot be added now and enforced later. Existing
-- overlaps must be gone before this migration will apply at all.
--
--   SELECT a.id AS job_a, b.id AS job_b, a."technicianId", a."organizationId",
--          a."startDateTime" AS a_start, a."endDateTime" AS a_end,
--          b."startDateTime" AS b_start, b."endDateTime" AS b_end
--     FROM service_records a
--     JOIN service_records b
--       ON a."technicianId" = b."technicianId"
--      AND a.id < b.id
--      AND a."startDateTime" < b."endDateTime"
--      AND a."endDateTime" > b."startDateTime"
--    WHERE a."technicianId" IS NOT NULL
--      AND a."startDateTime" IS NOT NULL AND a."endDateTime" IS NOT NULL
--      AND b."startDateTime" IS NOT NULL AND b."endDateTime" IS NOT NULL
--      AND a."status" <> 'cancelled' AND b."status" <> 'cancelled'
--    ORDER BY a."organizationId", a."technicianId", a."startDateTime";
--
-- Swap "technicianId" for "workBayId" to find bay clashes.
--
-- Resolving them is a workshop decision, not a technical one: the overlap is a
-- real record of what was planned. Most are likely stale bookings that were
-- never cancelled. Do not bulk-edit times to force the constraint through --
-- that rewrites history to satisfy a migration.
-- ---------------------------------------------------------------------------
