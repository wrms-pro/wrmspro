-- Make payment idempotency enforced rather than advisory.
--
-- NOT IN prisma/migrations, because it can fail: if two rows already share an
-- externalId, this errors, and a failing deploy is a bad way to find out. Run
-- the detection query first.
--
-- WHY IT MATTERS
--
-- Four paths record a provider payment: the Stripe, PayPal and Vipps webhooks,
-- and the share-invoice verify route. Each checks `externalId` before
-- inserting. That is check-then-create, and nothing stops two of them
-- interleaving between the check and the insert.
--
-- This is not a theoretical race. The customer returning from Stripe Checkout
-- triggers the verify route at almost exactly the moment Stripe delivers the
-- webhook for the same session. Both read no existing row, both insert, and the
-- invoice is recorded as paid twice. Stripe also retries deliveries on timeout,
-- which is precisely when a slow handler produces a concurrent second attempt.
--
-- Partial, because `externalId` is NULL for manually entered payments and there
-- may be many of those. A plain unique index would allow only one.
--
-- BEFORE APPLYING -- find rows that would violate it:
--
--   SELECT "externalId", COUNT(*), SUM("amount"), array_agg("serviceRecordId")
--   FROM payments
--   WHERE "externalId" IS NOT NULL
--   GROUP BY "externalId"
--   HAVING COUNT(*) > 1;
--
-- Any row this returns is a payment recorded more than once. Decide what to do
-- with it -- refund, delete the duplicate, or leave it and record why -- before
-- creating the index. Do not delete anything without reading the amounts: two
-- rows with the same externalId and *different* amounts is a different problem.

CREATE UNIQUE INDEX CONCURRENTLY "payments_externalId_unique"
    ON "payments"("externalId")
    WHERE "externalId" IS NOT NULL;

-- CONCURRENTLY so the table is not locked against writes while it builds. That
-- means this cannot run inside a transaction, which is a second reason it is
-- not a Prisma migration.
