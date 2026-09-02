-- Restore audit_logs.organizationId to nullable.
--
-- Kept as a repair step: a database that applied the previous migration before
-- it was neutralised still has the NOT NULL constraint, and this removes it.
-- On a database that never had it, DROP NOT NULL on an already-nullable column
-- is a no-op, so this is safe to run anywhere.
--
-- Why it must be nullable at all is written up in the previous migration.

-- AlterTable
ALTER TABLE "audit_logs" ALTER COLUMN "organizationId" DROP NOT NULL;
