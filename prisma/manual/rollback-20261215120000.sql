-- Reversible rollback script for migration 20261215120000_idempotency_and_instance_heartbeat.
-- Neither table stores irreplaceable customer business data (only transient
-- instance heartbeats and short-lived mutation idempotency caches).

DROP INDEX IF EXISTS "idempotency_records_expiresAt_idx";
DROP INDEX IF EXISTS "idempotency_records_organizationId_idempotencyKey_key";
DROP TABLE IF EXISTS "idempotency_records";

DROP INDEX IF EXISTS "instance_heartbeats_expiresAt_idx";
DROP TABLE IF EXISTS "instance_heartbeats";
