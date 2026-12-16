-- Reversible rollback SQL for migration 20261216120000_share_link_expiry.
-- Drops only the additive nullable/default columns introduced in 20261216120000.

ALTER TABLE "inspections"
  DROP COLUMN IF EXISTS "shareNeverExpires",
  DROP COLUMN IF EXISTS "shareExpiresAt",
  DROP COLUMN IF EXISTS "shareRenewedAt",
  DROP COLUMN IF EXISTS "sharedAt";

ALTER TABLE "quotes"
  DROP COLUMN IF EXISTS "shareNeverExpires",
  DROP COLUMN IF EXISTS "shareExpiresAt",
  DROP COLUMN IF EXISTS "shareRenewedAt";

ALTER TABLE "service_records"
  DROP COLUMN IF EXISTS "shareNeverExpires",
  DROP COLUMN IF EXISTS "shareExpiresAt",
  DROP COLUMN IF EXISTS "shareRenewedAt",
  DROP COLUMN IF EXISTS "manuallyPaidAt";
