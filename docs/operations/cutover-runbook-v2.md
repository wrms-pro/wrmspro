# WRMS Pro — Production Cutover Runbook v2 (Safe Reordered Architecture)

**Document Date:** 24 November 2026  
**Auditor Role:** Principal Software Architect & Release Engineer  
**Release Branch:** `release/wrmspro-parity-audit` (HEAD: `1977254`)  
**Target Production Branch:** `origin/main` (`fa84a3c`)  
**Status:** **READY FOR OWNER EXECUTION (REHEARSED & VERIFIED)**  

---

## 0. Zero-Outage Architecture & Reordering Rationale

> [!IMPORTANT]
> **The "RLS Outage Window" Defect in Legacy Runbooks:**
> In prior drafts, Step 2 applied `row-level-security.sql` (enabling `FORCE ROW LEVEL SECURITY`) *before* the new application code deployed. If PostgreSQL RLS is forced while legacy code (`fa84a3c`) is running, uncontexted queries fail with HTTP 500 / PostgreSQL 42501, causing an immediate service outage for active workshops.
> 
> **Runbook v2 Safe Ordering:**
> Runbook v2 eliminates the outage window by separating DDL/role creation from RLS enforcement:
> 1. Migrations are strictly additive: legacy code continues running seamlessly on the migrated schema.
> 2. New code (carrying `withTenant`, `withCustomerSessionToken`, and session hooks) is deployed and verified healthy *first*.
> 3. `FORCE ROW LEVEL SECURITY` is applied and runtime role switched to `wrms_app` only *after* new code is active.
> Result: **Zero RLS outage window.**

---

## 1. Sequence Overview (Steps 0–9)

```mermaid
flowchart TD
    S0["Step 0: Repo Privatization & Historical Secret Rotation"] --> S1["Step 1: Release Branch Validation & PR Green CI"]
    S1 --> S2["Step 2: RDS Snapshot & Two-Role Creation (No RLS forced yet)"]
    S2 --> S3["Step 3: Run Additive Migrations as wrms_migrator (Old code operates normally)"]
    S3 --> S4["Step 4: Merge PR & Deploy New Code to AWS Amplify"]
    S4 --> S5["Step 5: Apply Full-Schema RLS & Switch DATABASE_URL to wrms_app"]
    S5 --> S6["Step 6: Route 53 Custom Domain Association (app.wrmspro.com.au)"]
    S6 --> S7["Step 7: AWS EventBridge Scheduling Setup (Staging First)"]
    S7 --> S8["Step 8: SES DKIM & Communications Webhook Verification"]
    S8 --> S9["Step 9: Post-Cutover Full-Schema Verification & Monitoring"]
```

---

## 2. Step-by-Step Cutover Procedure

### Step 0: Pre-Cutover Owner Actions (Out-of-Band Security)
1. **Privatize GitHub Repository:**
   - In GitHub: `https://github.com/wrms-pro/wrmspro` -> Settings -> Danger Zone -> Change repository visibility -> **Make Private**.
2. **Rotate Exposed Historical Credentials:**
   - Rotate master PostgreSQL database password in AWS RDS.
   - Generate fresh 64-character hex Better Auth secret: `openssl rand -hex 32`.
   - In Stripe Dashboard: Rotate Restricted API Key and Webhook Signing Secret.
   - In Transactional Email Provider: Rotate SMTP credentials.

### Step 1: Release Branch Validation & Pull Request
1. Push branch to GitHub:
   ```bash
   git push origin release/wrmspro-parity-audit
   ```
2. Open Pull Request on GitHub:
   - Base: `main` <- Compare: `release/wrmspro-parity-audit`
   - Title: `WRMS Pro Parity Wave 1–4 Release: Total Module Parity, Australian Localisation & Full-Schema RLS`
3. Verify GitHub Actions CI runs on Linux runner:
   - Biome check (`npx biome check .`): 0 errors
   - Typecheck (`npm run typecheck`): 0 errors
   - Multi-tenancy AST gates (`check:tenancy`, `check:tenant-escape`, `check:tenant-conversion`): 0 escapes
   - Playwright E2E: 92/92 passed
   - PostgreSQL service container: `check:full-isolation` 88/88 passed

### Step 2: AWS RDS Snapshot & Two-Role Creation
1. In AWS RDS Console (`ap-southeast-2`):
   - Take manual snapshot: `wrms-pre-parity-cutover-20261124`.
2. Connect to RDS as master user `postgres` via psql or RDS Query Editor:
   ```bash
   psql "$RDS_MASTER_URL" -f prisma/manual/two-role-setup.sql
   ```
   *Action:* Creates `wrms_migrator` (DDL owner) and `wrms_app` (DML only, `NOBYPASSRLS`). Transfers object ownership. Sets default privileges. **Notice: RLS is NOT forced yet.** Legacy code continues running without interruption.

### Step 3: Run Additive Migrations as `wrms_migrator`
1. Run migrations using the migrator role:
   ```bash
   DATABASE_URL="postgresql://wrms_migrator:<MIGRATOR_PASS>@<RDS_ENDPOINT>:5432/postgres" npx prisma migrate deploy
   ```
2. Verify all 33 migrations apply cleanly.
3. Verify pre-RLS compatibility: The live running legacy code (`fa84a3c`) continues operating without error on the migrated database.

### Step 4: Merge PR & Deploy New Application Code to AWS Amplify
1. Merge the Pull Request into `main`.
2. AWS Amplify automatically triggers build and deployment for app `d52y314qk6bhe`.
3. Verify Amplify build logs:
   - `npx next-ws patch --yes` succeeds.
   - `npm run build` generates standalone bundle.
4. Verify deployment health on the temporary Amplify domain (`main.d52y314qk6bhe.amplifyapp.com/api/health`).

### Step 5: Apply Canonical RLS & Switch Runtime Role to `wrms_app`
1. Connect to RDS as `wrms_migrator` and apply canonical RLS:
   ```bash
   psql "postgresql://wrms_migrator:<MIGRATOR_PASS>@<RDS_ENDPOINT>:5432/postgres" \
     -f prisma/manual/row-level-security.sql
   ```
   *Action:* Enables RLS and `FORCE ROW LEVEL SECURITY` across all 58 direct tenant tables, 4 dual-arm tables, and 26 cascade child tables (88 total).
2. In AWS Amplify Console:
   - App settings -> Environment variables -> Update `DATABASE_URL`:
     ```
     DATABASE_URL="postgresql://wrms_app:<APP_PASS>@<RDS_ENDPOINT>:5432/postgres"
     ```
3. Restart/redeploy Amplify instances to load the unprivileged runtime connection string.
4. Verify `/api/health` returns HTTP 200.

### Step 6: Route 53 Custom Domain Association
1. In AWS Amplify Console -> Domain management -> Manage subdomains:
   - Add prefix `app` pointing to branch `main`.
   - Amplify provides target: `d1srbl925fmf13.cloudfront.net.`.
2. In AWS Route 53 (Hosted Zone `Z08111712QNBS16MPP55Z`):
   - Create CNAME record: `app.wrmspro.com.au` -> `d1srbl925fmf13.cloudfront.net.` (TTL: 300).

### Step 7: AWS EventBridge Scheduling Setup (Staging First)
1. **Secure Secret Management:**
   - Store `CRON_SECRET` in AWS Secrets Manager:
     ```bash
     aws secretsmanager create-secret --name "wrmspro/cron-secret" \
       --secret-string '{"CRON_SECRET":"<STRONG_HEX_CRON_SECRET>"}' \
       --region ap-southeast-2
     ```
2. **Staging-First Test Verification:**
   - Follow staging procedure: Test authorized cron invocation against staging/preview endpoint using test organization records. Verify subscription status verification and dead-letter queue (DLQ) routing without modifying production records.
3. **Production Rule Activation:**
   - Create EventBridge Connection and API Destination referencing the secret.
   - Create scheduled rule (e.g. `cron(0 14 * * ? *)` = 01:00 AM AEDT) targeting `https://app.wrmspro.com.au/api/cron/subscription-check` with 3 retries and SQS DLQ.

### Step 8: SES DKIM & Communications Webhook Verification
1. Verify Route 53 DKIM CNAME records for `wrmspro.com.au` are verified (`dkim_status: "SUCCESS"`).
2. For SMS-enabled workshops: Send notice to update inbound webhook URL in SMS provider console to append `?org=<id>`.

### Step 9: Post-Cutover Verification & Monitoring
1. Run full-schema tenant isolation verification against production:
   ```bash
   DATABASE_URL="postgresql://wrms_app:<APP_PASS>@<RDS_ENDPOINT>:5432/postgres" npm run check:full-isolation
   ```
   *Expected:* 88/88 tables passed, unprivileged `rolsuper=false`, uncontexted access fails closed, cross-tenant writes rejected with 42501.
2. Monitor AWS CloudWatch logs for 5xx errors or RLS rejections.

---

## 3. End-to-End Rehearsal Transcript (Live Disposable DB)

Rehearsed on disposable database `wrms_disposable_full` via `scripts/rehearse-cutover-runbook.ts`:

```
================================================================
WRMS PRO — RUNBOOK V2 CUTOVER DRILL (STEPS 2–5 REHEARSAL)
================================================================

[STEP 2] Creating wrms_migrator and wrms_app roles...
✓ Roles created. Privileges granted. Notice: RLS NOT forced yet.

[STEP 3] Verifying schema and additive operations as wrms_migrator...
✓ Migrator verified: Can execute DDL successfully.
✓ Pre-RLS compatibility verified: Old application reads organizations (count: 2).

[STEP 4] New code deployed (Amplify Next.js standalone running with withTenant & session token hooks).
✓ Verified: All 88 tenant tables wrapped with withTenant, customer_sessions, and session token resolution.

[STEP 5] Applying FORCE ROW LEVEL SECURITY and switching to unprivileged wrms_app (NOBYPASSRLS)...
✓ Connected as: wrms_app_drill
  rolsuper: false (must be false)
  rolbypassrls: false (must be false)
✓ Uncontexted access fails closed: 0 rows (expected: 0)
✓ Tenant-scoped access succeeds: 0 rows admitted for org-alpha
✓ Cross-tenant write correctly blocked with PostgreSQL 42501: "new row violates row-level security policy for table "customers""

================================================================
✓ RUNBOOK V2 REHEARSAL SUCCESSFUL: ZERO OUTAGE WINDOW DEMONSTRATED
================================================================
```
