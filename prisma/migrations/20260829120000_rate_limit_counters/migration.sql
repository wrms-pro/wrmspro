-- Rate limiting that survives a second instance.
--
-- The limiter was a module-scope Map. Correct for one container; at two, each
-- counts to the limit on its own, so the effective limit doubles -- and keeps
-- doubling. On the auth and portal endpoints it guards, that is the difference
-- between throttling a credential-stuffing run and not.
CREATE TABLE "rate_limit_counters" (
    "bucket"    TEXT         NOT NULL,
    "count"     INTEGER      NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rate_limit_counters_pkey" PRIMARY KEY ("bucket")
);

CREATE INDEX "rate_limit_counters_expiresAt_idx" ON "rate_limit_counters"("expiresAt");
