-- Additive, non-destructive migration for distributed single-instance heartbeat
-- detection and tenant-scoped mutation idempotency deduplication.
-- Rollback SQL: prisma/manual/rollback-20261215120000.sql

CREATE TABLE IF NOT EXISTS "instance_heartbeats" (
    "instanceId" TEXT NOT NULL,
    "pid" INTEGER NOT NULL,
    "hostname" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instance_heartbeats_pkey" PRIMARY KEY ("instanceId")
);

CREATE INDEX IF NOT EXISTS "instance_heartbeats_expiresAt_idx"
    ON "instance_heartbeats"("expiresAt");

CREATE TABLE IF NOT EXISTS "idempotency_records" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "responseBody" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "idempotency_records_organizationId_idempotencyKey_key"
    ON "idempotency_records"("organizationId", "idempotencyKey");

CREATE INDEX IF NOT EXISTS "idempotency_records_expiresAt_idx"
    ON "idempotency_records"("expiresAt");
