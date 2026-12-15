# Support Runbook: Error Quotes (`WR-XXXXXX`)

When a WRMS Pro user sees an unexpected server/read/save failure, the error notice includes a 6-character support quote formatted as `WR-XXXXXX` (alphabet omits `I`, `O`, `0`, `1` so codes read unambiguously over the phone).

## How End-to-End Correlation Works

1. **Client & Proxy Origin:**
   - `src/lib/resilient-fetch.ts` attaches `X-Request-Id: WR-XXXXXX` to every outbound `/api/` request when not already present.
   - `src/proxy.ts` sanitizes any incoming `x-request-id` or generates `WR-XXXXXX` via `createCorrelationId()`, forwards it to downstream handlers, and echoes `x-request-id` back on HTTP responses.
2. **Server Error Logging (`src/lib/api-error.ts`, `src/lib/with-auth.ts`):**
   - `normalizeError(..., { operation, requestId })` reuses the incoming `WR-XXXXXX` correlation ID whenever withheld internal/infrastructure details are redacted.
   - All 4xx/5xx failures emit structured JSON via `logger.ts`:
     ```json
     {
       "level": "error",
       "msg": "action failed",
       "requestId": "WR-ARQ3KZ",
       "route": "/vehicles/cmxn8u19v00001kjn7nxioyp5",
       "orgId": "org_...",
       "userId": "user_...",
       "errorClass": "READ_FAILED",
       "statusCode": 500,
       "stackRef": "at getVehicle (src/features/vehicles/Actions/vehicleActions.ts:65:19)",
       "code": "INTERNAL_ERROR",
       "reference": "WR-ARQ3KZ"
     }
     ```

## Looking Up a Quote in AWS CloudWatch Logs / Amplify

1. Open **AWS CloudWatch** -> **Logs** -> **Log groups** for the Amplify SSR Compute function in `ap-southeast-2`.
2. Run **Logs Insights** with:
   ```sql
   fields @timestamp, level, msg, requestId, route, orgId, userId, errorClass, statusCode, stackRef, code
   | filter requestId = "WR-ARQ3KZ" or reference = "WR-ARQ3KZ"
   | sort @timestamp desc
   | limit 20
   ```
3. Interpret `errorClass`:
   - `READ_FAILED` / schema error (`P2022` / `P2021`): check `GET /api/health` for `"migrations": "out_of_sync"` and run `npx prisma migrate deploy` with the RDS master role.
   - `AUTH_EXPIRED`: confirm session / cookie domain configuration; verified clients auto-refresh once and redirect to `/login?returnTo=...`.
   - `SAVE_FAILED` / `SERVER_ERROR`: inspect `stackRef` and `err` (automatically secret-redacted by `src/lib/logger.ts`).
   - `SINGLE_INSTANCE_VIOLATION` (`CRITICAL` on boot/health): verify Amplify/container scaling is pinned to `1` instance.
