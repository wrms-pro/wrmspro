# WRMS Pro — Master Production Approvals & Verification Precheck

**Document Date:** 21 November 2026  
**Auditor Role:** Principal Software Architect, Senior Full-Stack Engineer, SaaS Billing Specialist & AWS Infrastructure Engineer  
**Release Branch:** `release/wrmspro-parity-audit` (Release HEAD: `5d2f334`)  
**Target Production Branch:** `origin/main`  
**Current Release Verdict:** **READY AFTER SPECIFIC APPROVALS**

> [!CAUTION]
> **MANDATORY HOLD:** No automated or manual production changes, merges to `main`, DNS updates, credential rotations, or deployments should be executed until each specific approval item below is authorized by the project owner.

---

## Part 1. Detailed Precheck of Verified Items

### 1. GitHub Repository Visibility & Credential Exposure (Rule R2)
- **Current Verified State**:
  - `https://github.com/wrms-pro/wrmspro.git` is **PUBLIC** (`curl -s -o NUL -w "%{http_code}"` returns HTTP 200).
  - Historical commits in public Git history (`58a75db`, `974bcda`, `e5ba684`, `3f5a8f6`, `1feb14a`) in `src/lib/env.ts` and `scripts/baseline-db.js` contain:
    - Active AWS RDS PostgreSQL production database master password and connection string.
    - Active `BETTER_AUTH_SECRET` session signing secret.
    - Historical SMTP and Stripe integration configurations.
  - Current working tree in `release/wrmspro-parity-audit` is clean (`src/lib/env.ts` exports `export const generatedEnv = {}`).
- **Exact Proposed Change**:
  1. Set GitHub repository `https://github.com/wrms-pro/wrmspro` visibility to **PRIVATE** in GitHub Settings -> Danger Zone -> Change repository visibility.
  2. Schedule credential rotation for AWS RDS PostgreSQL, Better Auth secret, Stripe, and SMTP (detailed in Items 2 and 10).
  3. (Optional post-private): Run `git-filter-repo` to expunge historical commits in `src/lib/env.ts`.
- **Risk & Affected Services**: Zero application downtime for setting repository to private. AWS Amplify uses GitHub App authorization which persists seamlessly across public/private visibility changes.
- **Required Access**: GitHub repository Owner / Admin access.
- **Backup / Recovery**: Local Git checkpoints verified at `backup/wrmspro-pre-parity-audit-2026-11-21` and `wrmspro-untracked-backup-2026-11-21.zip`.
- **Rollback Procedure**: Can revert visibility to public in GitHub settings if needed.
- **Post-Change Verification**: `curl -s -o NUL -w "%{http_code}" https://github.com/wrms-pro/wrmspro` returns HTTP 404/302 when unauthenticated.

---

### 2. RDS Application-Role SQL Review & Hardening (Item 9 Review)

#### Architectural Review of Previous Proposed SQL
The previously proposed SQL:
```sql
CREATE ROLE wrms_app_v2 WITH LOGIN PASSWORD '<NEW_STRONG_PASSWORD>';
GRANT ALL PRIVILEGES ON DATABASE postgres TO wrms_app_v2;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO wrms_app_v2;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO wrms_app_v2;
```
**Critical Deficiencies Identified:**
1. **Excessive Privilege:** `GRANT ALL PRIVILEGES ON DATABASE` grants administrative database rights (`CREATE TABLESPACE`, `TEMP`, etc.). Under the principle of least privilege, the runtime application role only requires `CONNECT`.
2. **Missing Future Object Grants (`ALTER DEFAULT PRIVILEGES`):** `GRANT ... ON ALL TABLES` only applies to *existing* tables. When future Prisma migrations execute, any newly created tables or sequences will **fail** with permission denied errors for `wrms_app_v2` unless default privileges are explicitly configured.
3. **Prisma Migrations Requirement:** If `wrms_app_v2` is used as the single connection string on Amplify to run `npx prisma migrate deploy`, it requires DDL privileges (`USAGE, CREATE` on schema `public`).
4. **Row Level Security (RLS) & Non-Superuser Impact:** Table owners and superusers bypass RLS by default. By creating a non-owner, non-superuser role (`NOSUPERUSER`), PostgreSQL will enforce RLS on `wrms_app_v2`. If RLS policies are enabled on tables, queries executed without setting session tenant context (`SET LOCAL app.current_tenant_id`) will return empty results. Because WRMS Pro enforces tenant isolation at the application layer (`withTenant`), `wrms_app_v2` must either have `BYPASSRLS` or Prisma migrations must be run by an owner role.

#### Hardened, Production-Ready Application Role SQL (Do Not Run Yet)
```sql
-- 1. Create the new application role with login
CREATE ROLE wrms_app_v2 WITH LOGIN PASSWORD '<NEW_STRONG_RANDOMLY_GENERATED_PASSWORD>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE;

-- 2. Grant connection and schema usage
GRANT CONNECT ON DATABASE postgres TO wrms_app_v2;
GRANT USAGE, CREATE ON SCHEMA public TO wrms_app_v2;

-- 3. Grant DML on existing objects
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app_v2;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO wrms_app_v2;

-- 4. CRITICAL: Grant DML on all FUTURE tables and sequences created by migrations
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app_v2;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO wrms_app_v2;

-- 5. RLS Governance: Ensure application queries function correctly with application-level withTenant
ALTER ROLE wrms_app_v2 BYPASSRLS;
```

---

### 3. Full Credential Rotation Procedure (Database, Better Auth, Stripe, SMTP)

#### Step 1: AWS RDS PostgreSQL Rotation (Zero-Downtime)
1. Execute the hardened SQL above to create `wrms_app_v2` alongside existing `postgres`.
2. Update AWS Amplify Console environment variable:
   `DATABASE_URL="postgresql://wrms_app_v2:<NEW_PASSWORD>@wrms-pro-db-sydney-v2.cvkaau6iuzbq.ap-southeast-2.rds.amazonaws.com:5432/postgres?schema=public&sslmode=require"`
3. Redeploy Amplify branch `main`.
4. Verify application health check `/api/health`.
5. After 24 hours of stable operation, change the master `postgres` password in RDS.

#### Step 2: `BETTER_AUTH_SECRET` Session Secret Rotation
1. Generate new 64-character hex secret: `openssl rand -hex 32`.
2. Update `BETTER_AUTH_SECRET` in AWS Amplify Console.
3. Redeploy Amplify branch `main`.
4. **Application Impact:** Active user sessions signed with the old secret will become invalid; users will be redirected to `/auth/sign-in` to log in again. No data loss occurs.

#### Step 3: Stripe API & Webhook Secret Rotation
1. Log in to Stripe Dashboard -> Developers -> API keys.
2. Create a new Restricted Key with write permissions for Customers, Subscriptions, Invoices, PaymentIntents, and Checkout.
3. In Stripe Dashboard -> Webhooks -> Add endpoint (`https://app.wrmspro.com.au/api/webhooks/subscription`), obtain the new Signing Secret (`whsec_...`).
4. Update `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in AWS Amplify Console.
5. Redeploy Amplify.
6. Verify subscription checkout and webhook delivery, then revoke the old exposed API keys in Stripe Dashboard.

#### Step 4: SMTP Credential Rotation
1. Log in to your transactional email provider (AWS SES, SendGrid, or Resend).
2. Generate a new SMTP password / API token.
3. In AWS Amplify Console:
   - Delete the malformed split keys `"Variable"` and `"Value"`.
   - Update `SMTP_PASS` with the new password.
   - Set `SMTP_SECURE="true"` (for port 465).
4. Redeploy Amplify.
5. Test password reset flow at `/auth/forgot-password`.

---

### 4. Amplify Custom Domain & Route 53 Configuration for `app.wrmspro.com.au`
- **Current Verified State**:
  - AWS Amplify domain association for `wrmspro.com.au` (app `d52y314qk6bhe`) currently configures ONLY two subdomains:
    1. Apex `wrmspro.com.au` -> `d1srbl925fmf13.cloudfront.net`
    2. `www.wrmspro.com.au` -> `d1srbl925fmf13.cloudfront.net`
  - Subdomain `app.wrmspro.com.au` is **NOT configured in AWS Amplify**.
  - Route 53 hosted zone `Z08111712QNBS16MPP55Z` has **no DNS record** for `app.wrmspro.com.au`.
- **Exact Proposed Change**:
  1. In AWS Amplify Console -> `wrmspro-sydney` -> Domain management -> `wrmspro.com.au` -> **Manage subdomains**:
     - Add subdomain with prefix `app` pointing to branch `main`.
     - Save. Amplify will initiate ACM SSL certificate validation and output the designated CloudFront distribution target (`d1srbl925fmf13.cloudfront.net`).
  2. In AWS Route 53 (Hosted Zone `Z08111712QNBS16MPP55Z`):
     - Create a CNAME record:
       - **Record Name**: `app.wrmspro.com.au`
       - **Record Type**: `CNAME`
       - **Value / Target**: `d1srbl925fmf13.cloudfront.net.`
       - **TTL**: 300 seconds
- **Risk & Affected Services**: Zero risk to apex domain `wrmspro.com.au` or `www.wrmspro.com.au`.
- **Post-Change Verification**:
  - `Resolve-DnsName app.wrmspro.com.au` resolves to CloudFront.
  - `curl -I https://app.wrmspro.com.au/` returns HTTP 200 or 307 redirect with valid SSL.

---

### 5. `SMTP_SECURE` Resolution
- **Code Inspection & Verification**:
  - In `src/lib/email.ts` line 156:
    `secure: process.env.SMTP_SECURE === "true" || process.env.SMTP_PORT === "465"`
  - When port is 465 (direct TLS), `secure: true` is required.
  - When port is 587 (STARTTLS), `secure: false` is required (nodemailer starts plain text and issues `STARTTLS`).
- **Amplify Malformed Entry Resolution**:
  - Delete split keys `"Variable"` and `"Value"`.
  - Because `SMTP_PORT="465"`, set `SMTP_SECURE="true"`.

---

### 6. Multi-Instance Scaling & Realtime Limitations

| Subsystem | Verified Current State | Risk Analysis & Fact Distinction | Production Recommendation |
| :--- | :--- | :--- | :--- |
| **Shared S3 Storage** | Verified. `STORAGE_DRIVER=s3`, bucket `wrms-pro-assets-sydney-tcga9x` in `ap-southeast-2` via `src/lib/storage/s3-driver.ts`. | Tenant-isolated paths (`<orgId>/<category>/<file>`) and presigned S3 URLs scale seamlessly across instances. | Retain current S3 driver configuration. |
| **Shared Rate Limiting** | Verified. Implemented in `src/lib/rate-limit.ts`. | Database-backed via PostgreSQL fixed-window rows (`RateLimit` model). Synchronizes across all Amplify SSR instances. | Database-backed rate limiter is healthy. ElastiCache Redis is only required if traffic exceeds 10,000 req/min. |
| **Cross-Instance Realtime** | In-process `notificationBus` (`EventEmitter`) in `src/app/api/protected/ws/route.ts`. | In multi-container/serverless Amplify deployments, WebSockets do not broadcast cross-container, and serverless instances terminate idle sockets. | **Workboard UI already implements automatic polling fallback.** Formally document this behavior for V1 release; plan AWS API Gateway WebSocket or Redis Pub/Sub for enterprise multi-server tier. |
| **`next-ws` Build Patching** | `amplify.yml` executes `npm install ... --ignore-scripts`, which skips `next-ws patch --yes`. | Without the patch, Next.js does not invoke the WebSocket `UPGRADE` handler in custom server setups. | Add `npx next-ws patch --yes` to `amplify.yml` build phase before `npm run build`. |

---

### 7. Docker Self-Hosting vs README Contradiction (Commercial Decision)
- **Current Verified State**:
  - `README.md` (lines 20-30): Explicitly states WRMS Pro is proprietary software owned by Origo One, delivered as a cloud-hosted SaaS with **no self-hosted edition**.
  - `src/app/(public)/page.tsx` (lines 168, 206, 841, 876, 882, 885): Marketing copy claims:
    *"Managed cloud or fully self-hosted — your call"*, *"Deploy with Docker on your own server"*, *"White-label your own platform name"*.
- **Exact Proposed Change (Awaiting Origo One Decision)**:
  - **Option A (Recommended for SaaS Launch):** Remove Docker self-hosting and white-label claims from `src/app/(public)/page.tsx` to align with the cloud subscription business model and avoid customer disputes.
  - **Option B (Dual Delivery):** Maintain marketing claims, which requires packaging a self-hosted Docker Compose distribution, automated license key server, and offline license validator.

---

### 8. External Integrations Developer App Registrations
Before Australian workshops can connect their external accounts, register developer application credentials in:
1. **Google Cloud Console:** Calendar API, `calendar.events` scope, redirect URI `https://app.wrmspro.com.au/api/integrations/oauth/google/callback`.
2. **Microsoft Entra ID:** Graph v1.0 `Calendars.ReadWrite`, redirect URI `https://app.wrmspro.com.au/api/integrations/oauth/microsoft/callback`.
3. **Zoom App Marketplace:** Meeting write permissions, redirect URI `https://app.wrmspro.com.au/api/integrations/oauth/zoom/callback`.
4. **Intuit Developer Portal:** Accounting API scope, redirect URI `https://app.wrmspro.com.au/api/integrations/oauth/quickbooks/callback`.

---

## Part 2. Final Pre-Release Checklist

| Step | Action Item | Target System | Pre-Requisite Approval | Status |
| :---: | :--- | :--- | :---: | :---: |
| **1** | Set GitHub repository visibility to **PRIVATE** | GitHub Settings | Required (Item 1) | **PENDING APPROVAL** |
| **2** | Add CNAME record for `app.wrmspro.com.au` | AWS Amplify & Route 53 | Required (Item 4) | **PENDING APPROVAL** |
| **3** | Clean Amplify environment variables (`SMTP_SECURE="true"`) | AWS Amplify Console | Required (Item 5) | **PENDING APPROVAL** |
| **4** | Execute zero-downtime RDS credential rotation (Hardened SQL) | AWS RDS & Amplify Console | Required (Items 2 & 3) | **PENDING APPROVAL** |
| **5** | Rotate Better Auth, Stripe, and SMTP secrets | External Consoles & Amplify | Required (Item 3) | **PENDING APPROVAL** |
| **6** | Resolve Self-Hosting marketing copy decision | Leadership Decision | Required (Item 7) | **PENDING APPROVAL** |
| **7** | Register OAuth apps (Google, M365, Zoom, QBO) | External Developer Consoles | Required (Item 8) | **PENDING REGISTRATION** |
| **8** | Add `npx next-ws patch --yes` to `amplify.yml` | Git Commit | Required (Item 6) | **READY TO COMMIT** |
| **9** | Create reviewable Pull Request (`release/wrmspro-parity-audit` -> `main`) | GitHub PR | Authorized after 1-8 | **READY TO OPEN** |
| **10** | Merge PR and trigger automated Amplify deployment | AWS Amplify (`main`) | Authorized after PR review | **READY TO DEPLOY** |
| **11** | Post-deployment smoke test on live domains | `https://www.wrmspro.com.au/` | Deployment complete | **READY TO VERIFY** |
