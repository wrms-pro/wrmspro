-- Wave 1: Workshop Workflow Settings, Opening Hours, Closures, Technician Absences, Warranty Tracking

-- CreateTable
CREATE TABLE "work_order_statuses" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'slate',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "notifyCustomer" BOOLEAN NOT NULL DEFAULT false,
    "messageTemplate" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organizationId" TEXT NOT NULL,

    CONSTRAINT "work_order_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workshop_closures" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "startTime" TEXT,
    "endTime" TEXT,
    "repeatsYearly" BOOLEAN NOT NULL DEFAULT false,
    "organizationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workshop_closures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technician_absences" (
    "id" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "startTime" TEXT,
    "endTime" TEXT,
    "reason" TEXT NOT NULL DEFAULT 'holiday',
    "note" TEXT,
    "technicianId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "technician_absences_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "warrantyStatus" TEXT;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "warrantyMonths" INTEGER;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "warrantyMileage" INTEGER;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "warrantyExpiresAt" TIMESTAMP(3);
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "warrantyNotes" TEXT;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "customStatusId" TEXT;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "customStatusSince" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "warrantyStatus" TEXT;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "warrantyMonths" INTEGER;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "warrantyMileage" INTEGER;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "warrantyNotes" TEXT;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "warrantyStatus" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "warrantyMonths" INTEGER;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "warrantyMileage" INTEGER;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "warrantyExpiresAt" TIMESTAMP(3);
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "warrantyNotes" TEXT;

-- CreateIndex
CREATE INDEX "work_order_statuses_organizationId_stage_sortOrder_idx" ON "work_order_statuses"("organizationId", "stage", "sortOrder");

-- CreateIndex
CREATE INDEX "workshop_closures_organizationId_startDate_idx" ON "workshop_closures"("organizationId", "startDate");

-- CreateIndex
CREATE INDEX "technician_absences_organizationId_startDate_idx" ON "technician_absences"("organizationId", "startDate");

-- CreateIndex
CREATE INDEX "technician_absences_technicianId_idx" ON "technician_absences"("technicianId");

-- CreateIndex
CREATE INDEX "service_records_customStatusId_idx" ON "service_records"("customStatusId");

-- AddForeignKey
ALTER TABLE "work_order_statuses" ADD CONSTRAINT "work_order_statuses_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop_closures" ADD CONSTRAINT "workshop_closures_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_absences" ADD CONSTRAINT "technician_absences_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "technicians"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_absences" ADD CONSTRAINT "technician_absences_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_records" ADD CONSTRAINT "service_records_customStatusId_fkey" FOREIGN KEY ("customStatusId") REFERENCES "work_order_statuses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
