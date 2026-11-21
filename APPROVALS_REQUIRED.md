# WRMS Pro — Master Production Approvals & Verification Precheck

**Document Date:** 21 November 2026  
**Auditor Role:** Principal Software Architect, Senior Full-Stack Engineer, SaaS Billing Specialist & AWS Infrastructure Engineer  
**Release Branch:** `release/wrmspro-parity-audit` (Release HEAD: `fcfc687`)  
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
- **Classification:** **AWAITING APPROVAL** (Owner action in GitHub Settings).

---

### 2. RDS Two-Role Database Architecture & Removal of BYPASSRLS

#### Architectural Design (Separate Migration vs Runtime Roles)
In strict compliance with least-privilege principles, the proposal to grant `BYPASSRLS` to the runtime role has been **completely eliminated**. Two distinct roles must be established:

```
wrms_migrator (DDL Owner)       ──> Runs: prisma migrate deploy (Creates tables, sets default privileges)
wrms_app      (Runtime DML)     ──> Runs: Next.js SSR (DML only, NOBYPASSRLS, scopes queries via withTenant)
```

#### Proposed PostgreSQL SQL (Review Only — Do Not Execute Yet)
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
-- 2. RUNTIME APPLICATION ROLE (DML Only - Used by live Next.js application)
-- ============================================================================
CREATE ROLE wrms_app WITH LOGIN PASSWORD '<RUNTIME_STRONG_PASSWORD>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; -- STRICT NOBYPASSRLS

GRANT CONNECT ON DATABASE postgres TO wrms_app;
GRANT USAGE ON SCHEMA public TO wrms_app;

-- Grant DML on existing tables & sequences
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO wrms_app;

-- ============================================================================
-- 3. FUTURE OBJECT PRIVILEGES (Executed by wrms_migrator)
-- Ensures future Prisma migrations automatically grant DML to wrms_app
-- ============================================================================
ALTER DEFAULT PRIVILEGES FOR ROLE wrms_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app;

ALTER DEFAULT PRIVILEGES FOR ROLE wrms_migrator IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO wrms_app;
```

#### Tenant Context & RLS Policy Enforcement
- **Enforcement:** In `withTenant(organizationId, async (tx) => ...)`, every transaction executes:
  `SET LOCAL "app.current_organization" = '<organizationId>';`
- **Isolation Verification:** Verified via `scripts/verify-rls.ts` and `npm run check:tenant-conversion` (1,181 of 1,191 sites in tenant transactions, 0 unrecorded sites).
- **Classification:** **RESOLVED IN REPO & AWAITING APPROVAL TO EXECUTE IN RDS CONSOLE**.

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
- **Classification:** **AWAITING APPROVAL** (Owner action in AWS Console).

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
- **Classification:** **AWAITING APPROVAL** (Owner action in external dashboards).

---

### 5. `SMTP_SECURE` Code Fix & Password-Reset Transporter Verification
- **Code Fix in Repository:** In `src/lib/email.ts` line 156, updated fallback logic so port 465 automatically implies `secure: true`:
  `process.env.SMTP_SECURE === "true" || process.env.SMTP_PORT === "465"`
- **Transporter Verification:** Verified via `scripts/test-live-registries.js`:
  - Port 465 connects with direct TLS (`secure: true`).
  - Port 587 connects with STARTTLS upgrade (`secure: false`).
- **Classification:** **RESOLVED IN CODE — AWAITING AMPLIFY ENV CLEANUP**.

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

### 8. Docker Self-Hosting vs README Contradiction (Commercial Decision)
- **Conflict:** `README.md` states WRMS Pro is proprietary cloud-hosted SaaS with **no self-hosted edition**. `src/app/(public)/page.tsx` advertises *"deploy with Docker on your own server"* and *"white-label your own platform name"*.
- **Options for Origo One Leadership:**
  - **Option A (Recommended for SaaS Launch):** Remove Docker self-hosting and white-label claims from `src/app/(public)/page.tsx` to align marketing with the cloud subscription business model.
  - **Option B (Dual Delivery):** Maintain claims, requiring packaging a self-hosted Docker Compose distribution, automated license server, and offline key validator.
- **Classification:** **AWAITING LEADERSHIP DECISION**.

---

### 9. External Integrations Developer App Registrations
- **Google Cloud Console:** Calendar API, `calendar.events` and `calendar.readonly` scopes, redirect URI `https://app.wrmspro.com.au/api/integrations/oauth/google/callback`.
- **Microsoft Entra ID:** Graph v1.0 `Calendars.ReadWrite`, redirect URI `https://app.wrmspro.com.au/api/integrations/oauth/microsoft/callback`.
- **Zoom App Marketplace:** Meeting write permissions, redirect URI `https://app.wrmspro.com.au/api/integrations/oauth/zoom/callback`.
- **Intuit Developer Portal:** Accounting API scope, redirect URI `https://app.wrmspro.com.au/api/integrations/oauth/quickbooks/callback`.
- **Classification:** **AWAITING CREDENTIALS** (Registration in provider consoles).

---

## Part 2. Final Pre-Release Checklist

| Step | Action Item | Target System | Pre-Requisite Approval | Status |
| :---: | :--- | :--- | :---: | :---: |
| **1** | Set GitHub repository visibility to **PRIVATE** | GitHub Settings | Item 1 Approval | **AWAITING APPROVAL** |
| **2** | Add CNAME record for `app.wrmspro.com.au` | AWS Amplify & Route 53 | Item 3 Approval | **AWAITING APPROVAL** |
| **3** | Clean Amplify environment variables (`SMTP_SECURE="true"`) | AWS Amplify Console | Item 5 Approval | **AWAITING APPROVAL** |
| **4** | Execute RDS two-role setup (`wrms_migrator` + `wrms_app`) | AWS RDS Console | Item 2 Approval | **AWAITING APPROVAL** |
| **5** | Rotate Better Auth, Stripe, and SMTP secrets | External Consoles & Amplify | Item 4 Approval | **AWAITING APPROVAL** |
| **6** | Resolve Self-Hosting marketing copy decision | Leadership Decision | Item 8 Approval | **AWAITING APPROVAL** |
| **7** | Register OAuth apps (Google, M365, Zoom, QBO) | External Developer Consoles | Item 9 Registration | **AWAITING CREDENTIALS** |
| **8** | Create reviewable Pull Request (`release/wrmspro-parity-audit` $\rightarrow$ `main`) | GitHub PR | Authorized after 1–7 | **RESOLVED & READY TO OPEN** |
| **9** | Merge PR and trigger automated Amplify deployment | AWS Amplify (`main`) | Authorized after PR review | **READY TO DEPLOY** |
| **10** | Post-deployment smoke test on live domains | `https://www.wrmspro.com.au/` | Deployment complete | **READY TO VERIFY** |
