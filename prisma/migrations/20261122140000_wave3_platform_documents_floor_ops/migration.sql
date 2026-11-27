-- Wave 3: Platform, Documents & Floor Operations Additive Migration
-- Tables: import_batches, import_row_errors, inspection_reminder_campaigns,
-- inspection_reminder_sends, document_designs, document_design_snapshots,
-- realtime_activities, backup_destinations, backup_runs, member_signatures, technician_login_codes

-- CreateTable
CREATE TABLE "import_batches" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "importedRows" INTEGER NOT NULL DEFAULT 0,
    "failedRows" INTEGER NOT NULL DEFAULT 0,
    "columnMapping" JSONB NOT NULL DEFAULT '{}',
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_row_errors" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "rowData" JSONB NOT NULL DEFAULT '{}',
    "error" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_row_errors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_reminder_campaigns" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "intervalMonths" INTEGER NOT NULL DEFAULT 12,
    "advanceDays" INTEGER NOT NULL DEFAULT 14,
    "channels" JSONB NOT NULL DEFAULT '["sms","email"]',
    "template" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inspection_reminder_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_reminder_sends" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "customerId" TEXT,
    "channel" TEXT NOT NULL DEFAULT 'sms',
    "recipient" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "token" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspection_reminder_sends_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_designs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "documentType" TEXT NOT NULL DEFAULT 'invoice',
    "sections" JSONB NOT NULL DEFAULT '[]',
    "showWarranty" BOOLEAN NOT NULL DEFAULT true,
    "showConditionMap" BOOLEAN NOT NULL DEFAULT true,
    "customCss" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_designs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_design_snapshots" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "designId" TEXT,
    "documentId" TEXT NOT NULL,
    "documentType" TEXT NOT NULL DEFAULT 'invoice',
    "config" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_design_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "realtime_activities" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "realtime_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_destinations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 's3',
    "bucket" TEXT NOT NULL,
    "region" TEXT NOT NULL DEFAULT 'ap-southeast-2',
    "endpoint" TEXT,
    "encryptedCredentials" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "schedule" TEXT DEFAULT 'daily',
    "retentionDays" INTEGER NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "backup_destinations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_runs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "byteSize" BIGINT,
    "checksum" TEXT,
    "durationMs" INTEGER,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_signatures" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "signatureData" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technician_login_codes" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "technicianId" TEXT NOT NULL,
    "hashedPin" TEXT NOT NULL,
    "kioskToken" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "technician_login_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "import_batches_organizationId_idx" ON "import_batches"("organizationId");
CREATE INDEX "import_row_errors_batchId_idx" ON "import_row_errors"("batchId");
CREATE INDEX "import_row_errors_organizationId_idx" ON "import_row_errors"("organizationId");
CREATE INDEX "inspection_reminder_campaigns_organizationId_idx" ON "inspection_reminder_campaigns"("organizationId");
CREATE UNIQUE INDEX "inspection_reminder_sends_token_key" ON "inspection_reminder_sends"("token");
CREATE INDEX "inspection_reminder_sends_campaignId_idx" ON "inspection_reminder_sends"("campaignId");
CREATE INDEX "inspection_reminder_sends_organizationId_idx" ON "inspection_reminder_sends"("organizationId");
CREATE INDEX "document_designs_organizationId_idx" ON "document_designs"("organizationId");
CREATE INDEX "document_design_snapshots_documentId_idx" ON "document_design_snapshots"("documentId");
CREATE INDEX "document_design_snapshots_organizationId_idx" ON "document_design_snapshots"("organizationId");
CREATE INDEX "realtime_activities_channel_idx" ON "realtime_activities"("channel");
CREATE INDEX "realtime_activities_organizationId_createdAt_idx" ON "realtime_activities"("organizationId", "createdAt");
CREATE INDEX "backup_destinations_organizationId_idx" ON "backup_destinations"("organizationId");
CREATE INDEX "backup_runs_destinationId_idx" ON "backup_runs"("destinationId");
CREATE INDEX "backup_runs_organizationId_idx" ON "backup_runs"("organizationId");
CREATE UNIQUE INDEX "member_signatures_organizationId_memberId_key" ON "member_signatures"("organizationId", "memberId");
CREATE INDEX "member_signatures_organizationId_idx" ON "member_signatures"("organizationId");
CREATE UNIQUE INDEX "technician_login_codes_kioskToken_key" ON "technician_login_codes"("kioskToken");
CREATE UNIQUE INDEX "technician_login_codes_organizationId_technicianId_key" ON "technician_login_codes"("organizationId", "technicianId");
CREATE INDEX "technician_login_codes_organizationId_idx" ON "technician_login_codes"("organizationId");

-- AddForeignKey
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "import_row_errors" ADD CONSTRAINT "import_row_errors_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "import_row_errors" ADD CONSTRAINT "import_row_errors_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "import_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inspection_reminder_campaigns" ADD CONSTRAINT "inspection_reminder_campaigns_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inspection_reminder_sends" ADD CONSTRAINT "inspection_reminder_sends_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inspection_reminder_sends" ADD CONSTRAINT "inspection_reminder_sends_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "inspection_reminder_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inspection_reminder_sends" ADD CONSTRAINT "inspection_reminder_sends_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inspection_reminder_sends" ADD CONSTRAINT "inspection_reminder_sends_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "document_designs" ADD CONSTRAINT "document_designs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_design_snapshots" ADD CONSTRAINT "document_design_snapshots_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_design_snapshots" ADD CONSTRAINT "document_design_snapshots_designId_fkey" FOREIGN KEY ("designId") REFERENCES "document_designs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "realtime_activities" ADD CONSTRAINT "realtime_activities_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "backup_destinations" ADD CONSTRAINT "backup_destinations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "backup_runs" ADD CONSTRAINT "backup_runs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "backup_runs" ADD CONSTRAINT "backup_runs_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "backup_destinations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member_signatures" ADD CONSTRAINT "member_signatures_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "technician_login_codes" ADD CONSTRAINT "technician_login_codes_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "technician_login_codes" ADD CONSTRAINT "technician_login_codes_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "technicians"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security (RLS) Policies
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'wrms_app') THEN
        CREATE ROLE wrms_app;
    END IF;
END
$$;

ALTER TABLE "import_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_batches" FORCE ROW LEVEL SECURITY;
CREATE POLICY "import_batches_tenant_isolation" ON "import_batches"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "import_batches" TO wrms_app;

ALTER TABLE "import_row_errors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_row_errors" FORCE ROW LEVEL SECURITY;
CREATE POLICY "import_row_errors_tenant_isolation" ON "import_row_errors"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "import_row_errors" TO wrms_app;

ALTER TABLE "inspection_reminder_campaigns" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspection_reminder_campaigns" FORCE ROW LEVEL SECURITY;
CREATE POLICY "inspection_reminder_campaigns_tenant_isolation" ON "inspection_reminder_campaigns"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "inspection_reminder_campaigns" TO wrms_app;

ALTER TABLE "inspection_reminder_sends" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspection_reminder_sends" FORCE ROW LEVEL SECURITY;
CREATE POLICY "inspection_reminder_sends_tenant_isolation" ON "inspection_reminder_sends"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "inspection_reminder_sends" TO wrms_app;

ALTER TABLE "document_designs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "document_designs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "document_designs_tenant_isolation" ON "document_designs"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "document_designs" TO wrms_app;

ALTER TABLE "document_design_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "document_design_snapshots" FORCE ROW LEVEL SECURITY;
CREATE POLICY "document_design_snapshots_tenant_isolation" ON "document_design_snapshots"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "document_design_snapshots" TO wrms_app;

ALTER TABLE "realtime_activities" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "realtime_activities" FORCE ROW LEVEL SECURITY;
CREATE POLICY "realtime_activities_tenant_isolation" ON "realtime_activities"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "realtime_activities" TO wrms_app;

ALTER TABLE "backup_destinations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "backup_destinations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "backup_destinations_tenant_isolation" ON "backup_destinations"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "backup_destinations" TO wrms_app;

ALTER TABLE "backup_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "backup_runs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "backup_runs_tenant_isolation" ON "backup_runs"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "backup_runs" TO wrms_app;

ALTER TABLE "member_signatures" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_signatures" FORCE ROW LEVEL SECURITY;
CREATE POLICY "member_signatures_tenant_isolation" ON "member_signatures"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "member_signatures" TO wrms_app;

ALTER TABLE "technician_login_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "technician_login_codes" FORCE ROW LEVEL SECURITY;
CREATE POLICY "technician_login_codes_tenant_isolation" ON "technician_login_codes"
    USING ("organizationId" = current_setting('app.current_organization', true))
    WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "technician_login_codes" TO wrms_app;
