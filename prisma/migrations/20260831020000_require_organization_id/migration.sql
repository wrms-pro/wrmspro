-- Make organizationId required on the eight tenant-owned tables that can take
-- it, so the database enforces what the application's query filters attempt.
--
-- Gated on the backfill in prisma/manual/backfill-organization-id.sql leaving
-- no NULLs behind. SET NOT NULL takes an ACCESS EXCLUSIVE lock and scans each
-- table; at the stated scale that is brief, but it is a maintenance-window
-- operation rather than an online one.
--
-- audit_logs is deliberately absent. Its organization relation is
-- `onDelete: SetNull`, and a NOT NULL column that a foreign key sets to NULL is
-- accepted at DDL time and fails on the DELETE -- organisations would become
-- undeletable, months later, with an error naming a table nobody touched.
-- Authentication events have no organisation to attribute either: a failed
-- login is recorded precisely because the actor is not established.

BEGIN;

ALTER TABLE customers                ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE vehicles                 ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE service_records          ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE quotes                   ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE reminders                ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE inventory_parts          ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE app_settings             ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE custom_field_definitions ALTER COLUMN "organizationId" SET NOT NULL;

COMMIT;
