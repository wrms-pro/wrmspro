-- better-auth's two-factor plugin (1.6+) writes these columns. Without them
-- every attempt to enable 2FA failed with a 500 (tester report issue 11).
-- Additive and idempotent: no existing column or row is changed.
ALTER TABLE "two_factor" ADD COLUMN IF NOT EXISTS "verified" BOOLEAN DEFAULT true;
ALTER TABLE "two_factor" ADD COLUMN IF NOT EXISTS "failedVerificationCount" INTEGER DEFAULT 0;
ALTER TABLE "two_factor" ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP(3);
