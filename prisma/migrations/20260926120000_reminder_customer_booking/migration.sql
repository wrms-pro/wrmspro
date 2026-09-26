-- Inspection reminders that reach the customer, with a link to book a slot.
--
-- Additive: four nullable columns on reminders and a unique index on the
-- booking token. No existing row changes; every reminder starts with no
-- customer email sent and no link. Roll back by dropping the columns.

ALTER TABLE "reminders" ADD COLUMN IF NOT EXISTS "customerNotifiedAt" TIMESTAMP(3);
ALTER TABLE "reminders" ADD COLUMN IF NOT EXISTS "bookingToken" TEXT;
ALTER TABLE "reminders" ADD COLUMN IF NOT EXISTS "bookingTokenExpiresAt" TIMESTAMP(3);
ALTER TABLE "reminders" ADD COLUMN IF NOT EXISTS "bookedServiceRecordId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "reminders_bookingToken_key" ON "reminders"("bookingToken");
