# ADR-042: Resilient Error Taxonomy, Request Correlation, Idempotency & Drift Safety

**Status:** Accepted  
**Date:** 2026-12-15  
**Deciders:** Origo One / WRMS Pro Engineering  

## Context

In December 2026, two read-only routes (`/vehicles/[id]` and `/work-orders`) rendered `"Something went wrong saving that. Quote WR-XXXXXX if you contact support."` in production due to three compounding flaws:

1. Production RDS had not yet received migration `20261203120000_invoice_locking_shop_fee_snapshots` (`/api/health` reported `"migrations": "out_of_sync"`), causing implicit-column `serviceRecord` queries (`P2022`).
2. `withAuth()` inferred read vs write dynamically from minified JS function names when `readOnly: true` was omitted, misclassifying read queries as writes (`"saving"`).
3. `WR-XXXXXX` quotes were generated randomly inside catch blocks and not bound to inbound `X-Request-Id` telemetry or structured JSON logs.

## Decision

1. **Explicit Error Taxonomy (`src/lib/error-taxonomy.ts`):** Every client/server failure maps to `READ_FAILED`, `SAVE_FAILED`, `AUTH_EXPIRED`, `OFFLINE`, `SERVER_ERROR`, or `NOT_FOUND`. Read operations never display `"saving"`.
2. **Schema-Safe Core Selects (`src/lib/schema-safe-select.ts`):** Core vehicle/work-order/quote list and detail queries project baseline columns explicitly or fall back cleanly on `P2022`/`P2021` outside aborted SQL transactions.
3. **End-to-End Correlation (`X-Request-Id: WR-XXXXXX`):** `src/proxy.ts` and `src/lib/resilient-fetch.ts` stamp every request with a `WR-XXXXXX` identifier logged alongside `{ requestId, route, orgId, userId, errorClass, statusCode, stackRef }`.
4. **401 Refresh & Read Backoff (`src/lib/resilient-fetch.ts`):** Reads retry up to 3 times with exponential backoff on 5xx/network errors; 401s attempt one silent `/api/public/auth/get-session` refresh before redirecting to `/login?returnTo=...`.
5. **Mutation Idempotency & Offline Queue (`src/lib/idempotency.ts`, `src/lib/offline-queue.ts`):** Additive `idempotency_records` table (RLS-protected) deduplicates retried/replayed writes; failed/offline writes park in a non-blocking `"pending sync"` badge instead of blocking modals/error screens.
6. **Single-Instance Heartbeat Guard (`src/lib/instance-guard.ts`):** Additive `instance_heartbeats` table detects >1 active instance on boot and `/api/health`, logging `CRITICAL` and reporting `singleInstance.ok = false`.

## Consequences

- Zero UI redesign and zero destructive schema changes (`prisma/manual/rollback-20261215120000.sql` drops both additive operational tables cleanly if rolled back).
- CI enforces `check:drift` plus live `prisma migrate diff --exit-code` and post-deploy smoke checks (`scripts/post-deploy-smoke.ts`).
