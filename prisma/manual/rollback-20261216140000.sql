-- Reversible rollback SQL for migration 20261216140000_board_technician_and_integrations_platform.
-- Drops only the additive tables and columns introduced by 20261216140000.

DROP TABLE IF EXISTS "integration_logs";
DROP TABLE IF EXISTS "integration_jobs";
DROP TABLE IF EXISTS "integration_links";
DROP TABLE IF EXISTS "integration_connections";

DROP INDEX IF EXISTS "team_invitations_technicianId_idx";
ALTER TABLE "team_invitations" DROP COLUMN IF EXISTS "technicianId";
ALTER TABLE "technicians" DROP COLUMN IF EXISTS "phone";
