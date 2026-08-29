-- One instance at a time per scheduled job.
--
-- The twelve cron jobs run inside the Next.js process. At two instances every
-- one of them fires twice: two low-stock emails, two SMS, two recurring
-- invoices for the same period. That is risk R3 in the Phase 0 audit and it is
-- what blocks running more than one container.
--
-- A lease rather than a lock, because a lock needs someone to release it. An
-- instance that is OOM-killed mid-job releases nothing; its lease just lapses
-- and the next tick picks the work up.
CREATE TABLE "job_leases" (
    "name"      TEXT         NOT NULL,
    "holder"    TEXT         NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_leases_pkey" PRIMARY KEY ("name")
);

CREATE INDEX "job_leases_expiresAt_idx" ON "job_leases"("expiresAt");
