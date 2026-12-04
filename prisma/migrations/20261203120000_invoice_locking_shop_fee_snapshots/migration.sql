-- Safe additive columns for shop fees, document locking, and immutable invoice snapshots.
-- Existing customer data is untouched; all new columns are nullable or defaulted.

ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "shopFeeName" TEXT;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "shopFeeAmount" DECIMAL(19,4) NOT NULL DEFAULT 0;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "sentAt" TIMESTAMP(3);
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "designId" TEXT;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "issuedAt" TIMESTAMP(3);
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "issuedDesignSnapshotId" TEXT;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "issuedData" JSONB;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "lockedAt" TIMESTAMP(3);
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "lockedById" TEXT;
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "editUnlockedAt" TIMESTAMP(3);
ALTER TABLE "service_records" ADD COLUMN IF NOT EXISTS "editUnlockedById" TEXT;

ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "shopFeeName" TEXT;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "shopFeeAmount" DECIMAL(19,4) NOT NULL DEFAULT 0;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "sentAt" TIMESTAMP(3);
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "lockedAt" TIMESTAMP(3);
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "lockedById" TEXT;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "editUnlockedAt" TIMESTAMP(3);
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "editUnlockedById" TEXT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_records_designId_fkey') THEN
    ALTER TABLE "service_records"
      ADD CONSTRAINT "service_records_designId_fkey"
      FOREIGN KEY ("designId") REFERENCES "document_designs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_records_issuedDesignSnapshotId_fkey') THEN
    ALTER TABLE "service_records"
      ADD CONSTRAINT "service_records_issuedDesignSnapshotId_fkey"
      FOREIGN KEY ("issuedDesignSnapshotId") REFERENCES "document_design_snapshots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
