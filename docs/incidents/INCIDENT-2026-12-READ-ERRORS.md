# Incident Root-Cause Report — Dec 2026 Read-Only Routes Showing "Something went wrong saving that"

**Incident Date:** December 2026  
**Affected Routes:** `/vehicles/[id]` (observed `/vehicles/cmxn8u19v00001kjn7nxioyp5`) and `/work-orders`  
**User-Visible Symptom:** Full-page error `"Something went wrong saving that. Quote WR-XXXXXX if you contact support."` (observed `WR-ARQ3KZ`, `WR-LQB4F`) on read-only navigation (`GET`).

---

## One-Sentence Root Cause

Production RDS is missing columns from migration `20261203120000_invoice_locking_shop_fee_snapshots` (`/api/health` returns `"migrations": "out_of_sync"`), causing implicit-column Prisma queries in `getVehicle` and `getWorkOrders` to throw `P2022`, which `withAuth` misclassifies as `'write'` in minified production bundles because `readOnly: true` is omitted, rendering `"Something went wrong saving that. Quote WR-XXXXXX if you contact support."` across both read pages.

---

## Evidence & Failing Path Trace

1. **Production Schema Drift Confirmed (`/api/health`):**
   - Live check against `https://www.wrmspro.com.au/api/health` returned:
     ```json
     {"status":"ok","database":"ok","migrations":"out_of_sync","version":"0.1.0+c543588","commit":"c543588","latencyMs":38}
     ```
   - `src/lib/db-schema-guard.ts` checks `REQUIRED_SCHEMA_COLUMNS` including `service_records` (`shopFeeAmount`, `lockedAt`, `sentAt`, `designId`) and `quotes` (`shopFeeAmount`, `lockedAt`, `sentAt`) added in `prisma/migrations/20261203120000_invoice_locking_shop_fee_snapshots/migration.sql`.
   - When those columns do not exist in PostgreSQL, any Prisma query without an explicit schema-safe `select` selects all model columns and throws Prisma error `P2022` (column does not exist).

2. **Failing Read Paths:**
   - `/vehicles/[id]` (`src/app/(authenticated)/vehicles/[id]/page.tsx`, lines 110–121) awaits `getVehicle(id)` (`src/features/vehicles/Actions/vehicleActions.ts`), which executes `tx.vehicle.findFirst({ include: { serviceRecords: ... } })` with implicit `serviceRecords` column selection and without `readOnly: true`.
   - `/work-orders` (`src/app/(authenticated)/work-orders/page.tsx`, lines 43–54) awaits `getWorkOrders(...)` (`src/features/vehicles/Actions/serviceActions.ts`), which executes `tx.serviceRecord.findMany({ include: ... })` with implicit `serviceRecord` column selection and without `readOnly: true`.
   - Both pages render `result.error` directly inside a full-viewport centered container when `!result.success || !result.data`.

3. **Why Reads Reported `"saving"` (`src/lib/with-auth.ts` & `src/lib/errors.ts`):**
   - `src/lib/with-auth.ts` (lines 97–100) infers read vs write dynamically when `options.readOnly` is not set:
     ```ts
     const resolvedActionName = options.actionName || action.name || getCallerActionName(callerStack)
     const isReadAction =
       options.readOnly === true || /^(get|list|fetch|search)/i.test(resolvedActionName)
     ```
   - In production builds (`next build`), mangled/minified chunk function names and stack frames lose `get*` / `list*` names. Over 100 read actions across `src/features/**/Actions/*Actions.ts` omit `readOnly: true`, causing `isReadAction` to resolve to `false` (`operation: 'write'`).
   - `src/lib/errors.ts` (lines 203–215) handles unknown Prisma codes (`P2022` is not in `PRISMA_ERRORS`) by generating a fresh server-side `WR-XXXXXX` string and interpolating `actionVerb = options.operation === 'read' ? 'loading' : 'saving'`, producing `"Something went wrong saving that. Quote WR-XXXXXX if you contact support."`.

4. **Why `WR-XXXXXX` Did Not Correlate End-to-End:**
   - Client requests did not originate or forward `X-Request-Id: WR-XXXXXX`; `src/proxy.ts` generated an unrelated UUID `x-request-id`.
   - Server 4xx/5xx responses outside `withAuth`/`apiError` lacked uniform `{ requestId, route, orgId, userId, errorClass, statusCode, stackRef }` logging keyed directly on the `WR-XXXXXX` support quote.

5. **Contributing Systemic Gaps Identified:**
   - No typed client error taxonomy distinguishing `READ_FAILED`, `SAVE_FAILED`, `AUTH_EXPIRED`, `OFFLINE`, `SERVER_ERROR`, and `NOT_FOUND`.
   - No client 401 silent session refresh + single retry before redirecting to sign-in with `returnTo`.
   - No transient read backoff/retry or mutation idempotency keys / offline parked sync queue.
   - CI/deploy (`amplify.yml` / `.github/workflows/ci.yml`) lacked a production/deploy-target schema drift fail gate and post-deploy smoke test hitting `/api/health`, `/vehicles/[id]`, and `/work-orders`.
   - Known single-instance limit had no DB heartbeat check on boot to warn/flag multi-instance concurrency.
