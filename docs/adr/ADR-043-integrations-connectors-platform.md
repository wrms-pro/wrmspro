# ADR-043: Unified Integrations Connectors Platform, Credential Vault & Async Job Queue

- **Status:** Accepted
- **Date:** 2026-12-16
- **Related:** ADR-001 (Multi-Tenancy), ADR-003 (Background Jobs), `docs/integrations-blocked.md`

## Context

Previously, external integrations stored third-party keys inside generic `app_settings` rows with ad-hoc per-adapter HTTP calls, separate OAuth callback routes per vendor, and plaintext serialization into `/settings/integrations/[id]` Client Component props. There was no unified credential vault, no distributed/locked token refresh, no backoff-guarded integration job queue with dead-lettering, and no cursor-paged activity log per connection.

## Decision

1. **Tenant-Isolated Schema (`prisma/migrations/20261216140000_board_technician_and_integrations_platform`)**:
   - Added `integration_connections`, `integration_links`, `integration_jobs`, and `integration_logs` with Postgres `ENABLE` + `FORCE ROW LEVEL SECURITY` covering direct tenant scope and parent-derived `EXISTS` cascade rules (all 98 tenant tables verified via `scripts/generate-rls-policies.ts`).
2. **Sealed Credentials & Browser Zero-Leakage**:
   - `src/features/integrations/Lib/vault.ts` seals JSON credential bundles with AES-256-GCM (`v1.<iv>.<tag>.<ciphertext>`) using `INTEGRATIONS_ENCRYPTION_KEY` (falling back via HKDF-SHA256 from `BETTER_AUTH_SECRET`).
   - `readMaskedIntegrationSettings()` masks every secret via `SECRET_MASK` before Server Components pass initial props to Client Components; `saveIntegrationSettings()` ignores unchanged mask strings (`withoutUntouchedSecrets`) and encrypts/seals credentials on the server.
3. **Locked Token Refresh & Transaction-Safe HTTP Client**:
   - `refreshUnderLock()` uses an in-process per-connection promise lock while strictly separating `withTenant()` DB reads/writes from external OAuth `fetch()` calls (`check:network-in-tx` compliant).
   - `createConnectorHttp()` handles proactive expiry refresh, single 401 forced refresh, and 429/5xx exponential backoff retries.
4. **Unified OAuth 2.0 Router & Background Job Queue**:
   - `/api/integrations/[id]/oauth/{start,callback}` computes callback redirect URIs exclusively server-side (`redirectUriFor(appUrl('/'), id)`), binds `oauthState` to `organizationId`, and supports both platform-owned env apps and per-workshop credentials.
   - `jobs.ts` + `src/lib/cron/integration-jobs.ts` run under `withJobLease`, coalesce work by `idempotencyKey`, retry failed runs along `[60, 300, 1800, 7200, 21600]`s backoff, move exhausted jobs to `'dead'`, flag connections as `'error'`, and surface cursor-paged logs on `/settings/integrations/[id]`.

## Rollback

Additive schema changes reverse cleanly via `prisma/manual/rollback-20261216140000.sql`.
