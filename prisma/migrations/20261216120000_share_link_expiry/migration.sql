-- Additive & non-destructive migration for per-document Share Link expiry rules & tracking.
-- Ported & adapted for WRMS Pro (PostgreSQL 16).

ALTER TABLE "service_records"
  ADD COLUMN IF NOT EXISTS "manuallyPaidAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shareRenewedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shareExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shareNeverExpires" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "quotes"
  ADD COLUMN IF NOT EXISTS "shareRenewedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shareExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shareNeverExpires" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "inspections"
  ADD COLUMN IF NOT EXISTS "sharedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shareRenewedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shareExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shareNeverExpires" BOOLEAN NOT NULL DEFAULT false;
