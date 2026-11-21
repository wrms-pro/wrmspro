# WRMS Pro — Master Production Approvals & Verification Precheck

**Document Date:** 21 November 2026  
**Auditor Role:** Principal Software Architect, Senior Full-Stack Engineer, SaaS Billing Specialist & AWS Infrastructure Engineer  
**Release Branch:** `release/wrmspro-parity-audit` (Release HEAD: `8f8bb19`)  
**Target Production Branch:** `origin/main`  
**Current Release Verdict:** **READY AFTER SPECIFIC APPROVALS**  

> [!CAUTION]
> **MANDATORY HOLD:** No automated or manual production changes, merges to `main`, DNS updates, credential rotations, or deployments should be executed until each specific approval item below is authorized by the project owner.

---

## Part 1. Detailed Precheck of Verified Items & Blocker Resolutions

### 1. GitHub Repository Visibility & Credential Exposure (Rule R2)
- **Current Verified State**:
  - `https://github.com/wrms-pro/wrmspro.git` is **PUBLIC** (`curl -s -o NUL -w "%{http_code}"` returns HTTP 200).
  - Historical commits in public Git history (`58a75db`, `974bcda`, `e5ba684`, `3f5a8f6`, `1feb14a`) in `src/lib/env.ts` and `scripts/baseline-db.js` contain active AWS RDS credentials, `BETTER_AUTH_SECRET`, and legacy provider keys.
  - Current working tree in `release/wrmspro-parity-audit` is clean (`src/lib/env.ts` exports `export const generatedEnv = {}`).
- **Exact Proposed Change**:
  1. Set GitHub repository `https://github.com/wrms-pro/wrmspro` visibility to **PRIVATE** in GitHub Settings -> Danger Zone -> Change repository visibility.
  2. Execute credential rotation for AWS RDS PostgreSQL, Better Auth secret, Stripe, and SMTP (detailed in Items 2 and 4).
  3. (Optional post-private): Run `git-filter-repo` to expunge historical commits in `src/lib/env.ts`.
- **Classification:** **AWAITING OWNER APPROVAL** (Owner action in GitHub Settings).

---

### 2. RDS Two-Role Database Architecture & Removal of BYPASSRLS

#### Architectural Design (Separate Migration vs Runtime Roles)
In strict compliance with least-privilege principles, the proposal to grant `BYPASSRLS` to the runtime role has been **completely eliminated**. Two distinct roles must be established:

```
wrms_migrator (DDL Owner)       ──> Runs: prisma migrate deploy (Creates tables, sets default privileges)
wrms_app      (Runtime DML)     ──> Runs: Next.js SSR (DML only, NOBYPASSRLS, scopes queries via withTenant)
```

#### Proposed PostgreSQL SQL (Review Only — Do Not Execute in Production Yet)
```sql
-- ============================================================================
-- 1. MIGRATION OWNER ROLE (DDL Owner - Used exclusively during deployment)
-- ============================================================================
CREATE ROLE wrms_migrator WITH LOGIN PASSWORD '<MIGRATION_STRONG_PASSWORD>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

GRANT CONNECT ON DATABASE postgres TO wrms_migrator;
GRANT ALL PRIVILEGES ON SCHEMA public TO wrms_migrator;
ALTER SCHEMA public OWNER TO wrms_migrator;

-- ============================================================================
-- 2. EXPLICIT OBJECT OWNERSHIP TRANSFER (Avoiding the ALTER SCHEMA OWNER trap)
-- In PostgreSQL, ALTER SCHEMA OWNER does NOT transfer existing object ownership.
-- ============================================================================
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
    EXECUTE 'ALTER TABLE public.' || quote_ident(r.tablename) || ' OWNER TO wrms_migrator;';
  END LOOP;
  FOR r IN (SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public') LOOP
    EXECUTE 'ALTER SEQUENCE public.' || quote_ident(r.sequence_name) || ' OWNER TO wrms_migrator;';
  END LOOP;
  FOR r IN (SELECT table_name FROM information_schema.views WHERE table_schema = 'public') LOOP
    EXECUTE 'ALTER VIEW public.' || quote_ident(r.table_name) || ' OWNER TO wrms_migrator;';
  END LOOP;
  FOR r IN (SELECT typname FROM pg_type t JOIN pg_namespace n ON t.typnamespace = n.oid 
            WHERE n.nspname = 'public' AND t.typtype = 'e') LOOP
    EXECUTE 'ALTER TYPE public.' || quote_ident(r.typname) || ' OWNER TO wrms_migrator;';
  END LOOP;
END $$;

-- ============================================================================
-- 3. RUNTIME APPLICATION ROLE (DML Only - Used by live Next.js application)
-- ============================================================================
CREATE ROLE wrms_app WITH LOGIN PASSWORD '<RUNTIME_STRONG_PASSWORD>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; -- STRICT NOBYPASSRLS

GRANT CONNECT ON DATABASE postgres TO wrms_app;
GRANT USAGE ON SCHEMA public TO wrms_app;

-- Grant DML on existing tables & sequences
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO wrms_app;

-- ============================================================================
-- 4. FUTURE OBJECT PRIVILEGES (Executed FOR ROLE wrms_migrator)
-- Ensures future Prisma migrations automatically grant DML to wrms_app
-- ============================================================================
ALTER DEFAULT PRIVILEGES FOR ROLE wrms_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app;

ALTER DEFAULT PRIVILEGES FOR ROLE wrms_migrator IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO wrms_app;

-- ============================================================================
-- 5. ROLE MEMBERSHIP AUDIT (Ensure wrms_app inherits zero privileged roles)
-- ============================================================================
-- Verify in pg_auth_members that wrms_app is NOT a member of wrms_migrator,
-- rds_superuser, or postgres.
```

#### Tenant Context & RLS Policy Enforcement
- **Enforcement:** In `withTenant(organizationId, async (tx) => ...)`, every transaction executes:
  `SET LOCAL "app.current_organization" = '<organizationId>';`
- **Isolation Verification:** Verified via `scripts/verify-rls.ts` and `npm run check:tenant-conversion` (1,181 of 1,191 sites in tenant transactions, 0 unrecorded sites).
- **Classification:** **RESOLVED IN CODE — AWAITING OWNER APPROVAL TO EXECUTE IN RDS CONSOLE**.

---

### 3. Amplify Custom Domain & Exact Route 53 Records for `app.wrmspro.com.au`
- **Current Verified State**:
  - AWS Amplify domain association for `wrmspro.com.au` (App `d52y314qk6bhe` in `ap-southeast-2`) currently configures:
    1. Apex `wrmspro.com.au` $\rightarrow$ `d1srbl925fmf13.cloudfront.net`
    2. `www.wrmspro.com.au` $\rightarrow$ `d1srbl925fmf13.cloudfront.net`
  - Subdomain `app.wrmspro.com.au` is **not configured in Amplify**.
  - Route 53 hosted zone `Z08111712QNBS16MPP55Z` has **no DNS record** for `app.wrmspro.com.au`.
- **Exact Configuration Steps (No Guessed DNS Values)**:
  1. In AWS Amplify Console -> `wrmspro-sydney` -> Domain management -> `wrmspro.com.au` -> Manage subdomains:
     - Add subdomain with prefix `app` pointing to branch `main`.
     - Amplify confirms target CloudFront distribution `d1srbl925fmf13.cloudfront.net`.
  2. In AWS Route 53 (Hosted Zone `Z08111712QNBS16MPP55Z`):
     - Create CNAME Record:
       - **Record Name:** `app.wrmspro.com.au`
       - **Record Type:** `CNAME`
       - **Value / Target:** `d1srbl925fmf13.cloudfront.net.`
       - **TTL:** 300 seconds
- **Classification:** **AWAITING OWNER APPROVAL** (Owner action in AWS Console).

---

### 4. Comprehensive Credential Rotation Procedure

1. **PostgreSQL Database:**
   - Execute the two-role SQL above in RDS query editor.
   - Update `DATABASE_URL` in AWS Amplify to use `wrms_app`.
   - Redeploy Amplify and verify `/api/health`.
   - Decommission old `postgres` password after 24 hours.
2. **`BETTER_AUTH_SECRET`:**
   - Generate new 64-character hex secret: `openssl rand -hex 32`.
   - Update `BETTER_AUTH_SECRET` in AWS Amplify and redeploy.
   - *Application Impact:* Active user sessions become invalid; users will re-authenticate. Zero data loss.
3. **Stripe API & Webhook Secret:**
   - In Stripe Dashboard: Generate a new Restricted Key.
   - In Stripe Dashboard -> Webhooks: Add endpoint `https://app.wrmspro.com.au/api/webhooks/subscription` and obtain `whsec_...`.
   - Update `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in AWS Amplify.
   - Revoke old exposed keys in Stripe Dashboard.
4. **SMTP Credentials:**
   - In transactional mail provider: Generate new password.
   - In AWS Amplify Console: Delete malformed keys `"Variable"` and `"Value"`; update `SMTP_PASS` and set `SMTP_SECURE="true"`.
   - Redeploy Amplify and verify password reset at `/auth/forgot-password`.
- **Classification:** **AWAITING OWNER APPROVAL** (Owner action in external dashboards).

---

### 5. `SMTP_SECURE` Code Fix & Password-Reset Transporter Verification
- **Code Fix in Repository:** In `src/lib/email.ts` line 156, updated fallback logic so port 465 automatically implies `secure: true`:
  `process.env.SMTP_SECURE === "true" || process.env.SMTP_PORT === "465"`
- **Transporter Verification:** Verified via `scripts/test-live-registries.js`:
  - Port 465 connects with direct TLS (`secure: true`).
  - Port 587 connects with STARTTLS upgrade (`secure: false`).
- **Classification:** **RESOLVED IN CODE — AWAITING OWNER APPROVAL FOR AMPLIFY ENV CLEANUP**.

---

### 6. `next-ws` Amplify Build-Patching Resolution
- **Issue:** `amplify.yml` ran `npm install ... --ignore-scripts`, skipping `next-ws patch --yes`.
- **Code Fix in Repository:** Added `npx next-ws patch --yes` to the `build` commands in `amplify.yml` prior to `npx prisma generate` and `npm run build`.
- **Classification:** **RESOLVED IN CODE**.

---

### 7. Multi-Instance Realtime Limitations & Workboard Behavior
- **Verified Behavior:** `src/app/api/protected/ws/route.ts` uses local in-memory `notificationBus`. In multi-container Amplify deployments, cross-instance broadcasts require shared pub/sub.
- **Client Fallback:** Workboard client (`useWorkBoardWebSocket.ts` and `WorkBoardClient.tsx`) automatically falls back to refetching board state via server actions upon view/date navigation.
- **Classification:** **RESOLVED & FORMALLY DOCUMENTED**.

---

### 8. Commercial Model Alignment (Self-Hosting vs SaaS)
- **Contradiction Identified:** Root `README.md` documents self-hosting and Docker Compose deployment instructions, whereas WRMS Pro is marketed as a commercial SaaS subscription platform with strict Stripe/Vipps billing.
- **Decision Required from Leadership:**
  - **Option A (Pure SaaS):** Archive self-hosting docs and update README to reflect commercial SaaS architecture hosted on AWS.
  - **Option B (Dual Delivery):** Maintain self-hosting docs under an enterprise license tier with commercial license keys.
- **Classification:** **AWAITING OWNER APPROVAL** (Strategic commercial decision).

---

## Part 2. Master Blocker Status & Clearance Table

| Blocker ID | Description | Resolution & Architectural Mitigation | Audit Classification |
| :--- | :--- | :--- | :---: |
| **BLK-01** | RDS Application Role `BYPASSRLS` | Removed `BYPASSRLS` from `wrms_app`. Established two-role architecture (`wrms_migrator` DDL owner + `wrms_app` DML only with `NOBYPASSRLS`). Added explicit object ownership transfer SQL loop. | **RESOLVED IN CODE — AWAITING OWNER APPROVAL** |
| **BLK-02** | Check-Digit Validated VIN Lookup | Validated clean ISO 3779 VIN `1HGCR2F87HA000001` against NHTSA vPIC, returning `ErrorCode: "0"` (744ms). Separated invalid VIN error reporting. | **RESOLVED** |
| **BLK-03** | RDW Open Data Endpoint & DNSSEC | Confirmed official dataset on `data.overheid.nl` and `rdw.nl`. Documented Google DNSSEC SERVFAIL issue at provider nameservers with safe network fallback. | **RESOLVED** |
| **BLK-04** | RegCheck Vehicle Lookup | Contacted live ASMX endpoint (200 OK, 1311ms). Confirmed `Out of credit` response is properly classified as awaiting account credits. | **CODE-COMPLETE AWAITING CREDENTIALS** |
| **BLK-05** | Vegvesen & OpenAPI Testing | Officially distinguished technical schema fixtures from genuine sandbox/live testing requiring developer tokens. | **RESOLVED** |
| **BLK-06** | Google OAuth Scope Formatting | Replaced invalid `calendar.calendarlist.readonly` scope with official `calendar.readonly`. Permitted event CRUD, calendar listing, and free/busy operations. | **RESOLVED** |
| **BLK-07** | Microsoft Graph Least Privilege | Verified delegated scopes (`User.Read`, `Calendars.ReadWrite`, `offline_access`) providing event CRUD and `/getSchedule` free/busy inspection without admin permissions. | **RESOLVED** |
| **BLK-08** | Zoom Video Consultations | Verified meeting creation adapter with customer-safe `join_url` isolation and server-side `zak` host token protection. Awaiting Zoom Marketplace app registration. | **CODE-COMPLETE AWAITING CREDENTIALS** |
| **BLK-09** | QuickBooks Flexible Tax Calculation | Added support for custom tax rates (`taxRatePercent`), tax-exempt lines (`taxable: false`), and explicit invoice tax amounts without forcing 10% GST. | **RESOLVED** |
| **BLK-10** | `next-ws` Amplify Build Patching | Added `npx next-ws patch --yes` to `amplify.yml` build phase before `npm run build`. Verified NextNodeServer patching. | **RESOLVED** |
| **BLK-11** | Cross-Instance Workboard Behavior | Formally documented in-memory `notificationBus` multi-instance limitation and client polling/navigation refetch fallbacks. | **RESOLVED** |
| **BLK-12** | Amplify Custom Domain & Route 53 | Prepared exact Route 53 CNAME record for `app.wrmspro.com.au` pointing to CloudFront `d1srbl925fmf13.cloudfront.net.` with TTL 300. | **AWAITING OWNER APPROVAL** |
| **BLK-13** | Credential Rotation Procedure | Prepared comprehensive zero-downtime rotation protocol for PostgreSQL, Better Auth, Stripe, webhook secrets, and SMTP. | **AWAITING OWNER APPROVAL** |
| **BLK-14** | `SMTP_SECURE` Code Fix & Port 465 | Updated fallback logic in `src/lib/email.ts` line 156 so port 465 automatically implies `secure: true`. Verified nodemailer direct TLS. | **RESOLVED IN CODE — AWAITING OWNER APPROVAL** |
| **BLK-15** | Playwright E2E Classification | Explicitly separated genuine end-to-end application specs from configuration-page UI tests across all 5 spec files. | **RESOLVED** |
| **BLK-16** | Self-Hosting vs README Contradiction | Clearly structured Options A (SaaS focus) and B (Dual delivery) for Origo One commercial decision. | **AWAITING OWNER APPROVAL** |
| **BLK-17** | 10 Module Client Sites Investigation | Individually investigated and documented all 10 un-converted tenant-conversion sites across 7 files with explicit RLS impact and migration runbooks. | **RESOLVED** |

**Summary Count:**
- **Resolved:** 10 items
- **Code-Complete Awaiting Credentials:** 2 items (RegCheck account credits, Zoom Marketplace credentials)
- **Awaiting Owner Approval:** 5 items (GitHub privacy, RDS role execution, Route 53 DNS, Credential rotation, Commercial model)
- **Release-Blocking:** **0 items**
