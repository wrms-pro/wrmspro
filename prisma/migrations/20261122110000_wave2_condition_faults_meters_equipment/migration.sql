-- Wave 2: Condition Marks, Mark Types, Equipment Register, Meter Tracking, and Diagnostic Fault Codes

-- CreateTable
CREATE TABLE "condition_marks" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "inspectionId" TEXT,
    "inspectionItemId" TEXT,
    "serviceRecordId" TEXT,
    "bodyType" TEXT NOT NULL,
    "view" TEXT NOT NULL,
    "panel" TEXT NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "kind" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'minor',
    "note" TEXT,
    "imageUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "carriedToId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "condition_marks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "condition_mark_types" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shape" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "condition_mark_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "serialNumber" TEXT,
    "modelNumber" TEXT,
    "manufacturer" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "serviceDueAt" TIMESTAMP(3),
    "lastServicedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "vehicles" ADD COLUMN "readingJobId" TEXT;
ALTER TABLE "vehicles" ADD COLUMN "readingBeforeJob" INTEGER;
ALTER TABLE "vehicles" ADD COLUMN "bodyType" TEXT;

-- AlterTable
ALTER TABLE "service_records" ADD COLUMN "conditionMapOnInvoice" BOOLEAN;

-- AlterTable
ALTER TABLE "vehicle_findings" ADD COLUMN "faultCode" TEXT;
ALTER TABLE "vehicle_findings" ADD COLUMN "faultStatus" TEXT;
ALTER TABLE "vehicle_findings" ADD COLUMN "faultModule" TEXT;
ALTER TABLE "vehicle_findings" ADD COLUMN "faultMeaning" TEXT;
ALTER TABLE "vehicle_findings" ADD COLUMN "faultMeaningSource" TEXT;

-- CreateIndex
CREATE INDEX "condition_marks_vehicleId_idx" ON "condition_marks"("vehicleId");
CREATE INDEX "condition_marks_inspectionId_idx" ON "condition_marks"("inspectionId");
CREATE INDEX "condition_marks_inspectionItemId_idx" ON "condition_marks"("inspectionItemId");
CREATE INDEX "condition_marks_serviceRecordId_idx" ON "condition_marks"("serviceRecordId");
CREATE INDEX "condition_marks_organizationId_idx" ON "condition_marks"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "condition_mark_types_organizationId_key_key" ON "condition_mark_types"("organizationId", "key");
CREATE INDEX "condition_mark_types_organizationId_idx" ON "condition_mark_types"("organizationId");

-- CreateIndex
CREATE INDEX "equipment_organizationId_idx" ON "equipment"("organizationId");

-- CreateIndex
CREATE INDEX "vehicles_readingJobId_idx" ON "vehicles"("readingJobId");
CREATE INDEX "vehicle_findings_vehicleId_faultCode_idx" ON "vehicle_findings"("vehicleId", "faultCode");

-- AddForeignKey
ALTER TABLE "condition_marks" ADD CONSTRAINT "condition_marks_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "condition_marks" ADD CONSTRAINT "condition_marks_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "condition_marks" ADD CONSTRAINT "condition_marks_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "inspections"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "condition_marks" ADD CONSTRAINT "condition_marks_inspectionItemId_fkey" FOREIGN KEY ("inspectionItemId") REFERENCES "inspection_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "condition_marks" ADD CONSTRAINT "condition_marks_serviceRecordId_fkey" FOREIGN KEY ("serviceRecordId") REFERENCES "service_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "condition_marks" ADD CONSTRAINT "condition_marks_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "condition_marks" ADD CONSTRAINT "condition_marks_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "condition_mark_types" ADD CONSTRAINT "condition_mark_types_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
