-- Additive & reversible migration for:
--   1. On-board-only technicians (Technician.phone + TeamInvitation.technicianId)
--   2. Integrations Connectors Platform (integration_connections, integration_links, integration_jobs, integration_logs)
-- Zero customer-data destruction. PostgreSQL 16 (WRMS Pro).

ALTER TABLE "technicians"
  ADD COLUMN IF NOT EXISTS "phone" TEXT;

ALTER TABLE "team_invitations"
  ADD COLUMN IF NOT EXISTS "technicianId" TEXT;

CREATE INDEX IF NOT EXISTS "team_invitations_technicianId_idx"
  ON "team_invitations"("technicianId");

CREATE TABLE IF NOT EXISTS "integration_connections" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "connectorId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "label" TEXT,
  "credentials" TEXT,
  "settings" JSONB NOT NULL DEFAULT '{}',
  "state" JSONB NOT NULL DEFAULT '{}',
  "externalAccountId" TEXT,
  "externalAccountName" TEXT,
  "scopes" TEXT,
  "oauthState" TEXT,
  "lastHealthAt" TIMESTAMP(3),
  "lastSyncAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "integration_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "integration_connections_oauthState_key"
  ON "integration_connections"("oauthState");
CREATE UNIQUE INDEX IF NOT EXISTS "integration_connections_organizationId_connectorId_key"
  ON "integration_connections"("organizationId", "connectorId");
CREATE INDEX IF NOT EXISTS "integration_connections_organizationId_idx"
  ON "integration_connections"("organizationId");

CREATE TABLE IF NOT EXISTS "integration_links" (
  "id" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "remoteId" TEXT NOT NULL,
  "remoteUrl" TEXT,
  "metadata" JSONB,
  "checksum" TEXT,
  "remoteUpdatedAt" TIMESTAMP(3),
  "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "integration_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "integration_links_connectionId_entityType_entityId_key"
  ON "integration_links"("connectionId", "entityType", "entityId");
CREATE INDEX IF NOT EXISTS "integration_links_connectionId_remoteId_idx"
  ON "integration_links"("connectionId", "remoteId");
CREATE INDEX IF NOT EXISTS "integration_links_entityType_entityId_idx"
  ON "integration_links"("entityType", "entityId");

CREATE TABLE IF NOT EXISTS "integration_jobs" (
  "id" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "payload" JSONB,
  "idempotencyKey" TEXT,
  "status" TEXT NOT NULL DEFAULT 'queued',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "runAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedAt" TIMESTAMP(3),
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "integration_jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "integration_jobs_connectionId_idempotencyKey_key"
  ON "integration_jobs"("connectionId", "idempotencyKey");
CREATE INDEX IF NOT EXISTS "integration_jobs_status_runAfter_idx"
  ON "integration_jobs"("status", "runAfter");
CREATE INDEX IF NOT EXISTS "integration_jobs_connectionId_createdAt_idx"
  ON "integration_jobs"("connectionId", "createdAt");
CREATE INDEX IF NOT EXISTS "integration_jobs_organizationId_createdAt_idx"
  ON "integration_jobs"("organizationId", "createdAt");

CREATE TABLE IF NOT EXISTS "integration_logs" (
  "id" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "jobId" TEXT,
  "level" TEXT NOT NULL DEFAULT 'info',
  "message" TEXT NOT NULL,
  "details" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "integration_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "integration_logs_connectionId_createdAt_idx"
  ON "integration_logs"("connectionId", "createdAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'integration_connections_organizationId_fkey') THEN
    ALTER TABLE "integration_connections"
      ADD CONSTRAINT "integration_connections_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'integration_links_connectionId_fkey') THEN
    ALTER TABLE "integration_links"
      ADD CONSTRAINT "integration_links_connectionId_fkey"
      FOREIGN KEY ("connectionId") REFERENCES "integration_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'integration_jobs_connectionId_fkey') THEN
    ALTER TABLE "integration_jobs"
      ADD CONSTRAINT "integration_jobs_connectionId_fkey"
      FOREIGN KEY ("connectionId") REFERENCES "integration_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'integration_jobs_organizationId_fkey') THEN
    ALTER TABLE "integration_jobs"
      ADD CONSTRAINT "integration_jobs_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'integration_logs_connectionId_fkey') THEN
    ALTER TABLE "integration_logs"
      ADD CONSTRAINT "integration_logs_connectionId_fkey"
      FOREIGN KEY ("connectionId") REFERENCES "integration_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- RLS policies for the 4 new tenant tables (matching scripts/generate-rls-policies.ts)
ALTER TABLE "integration_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "integration_connections" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "integration_connections_tenant_isolation" ON "integration_connections";
CREATE POLICY "integration_connections_tenant_isolation" ON "integration_connections"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

ALTER TABLE "integration_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "integration_jobs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "integration_jobs_tenant_isolation" ON "integration_jobs";
CREATE POLICY "integration_jobs_tenant_isolation" ON "integration_jobs"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

ALTER TABLE "integration_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "integration_links" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "integration_links_tenant_isolation" ON "integration_links";
CREATE POLICY "integration_links_tenant_isolation" ON "integration_links"
  USING (EXISTS (SELECT 1 FROM "integration_connections" p WHERE p.id = "integration_links"."connectionId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM "integration_connections" p WHERE p.id = "integration_links"."connectionId" AND p."organizationId" = current_setting('app.current_organization', true)));

ALTER TABLE "integration_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "integration_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "integration_logs_tenant_isolation" ON "integration_logs";
CREATE POLICY "integration_logs_tenant_isolation" ON "integration_logs"
  USING (EXISTS (SELECT 1 FROM "integration_connections" p WHERE p.id = "integration_logs"."connectionId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM "integration_connections" p WHERE p.id = "integration_logs"."connectionId" AND p."organizationId" = current_setting('app.current_organization', true)));
