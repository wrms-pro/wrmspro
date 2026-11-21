# WRMS Pro — Master Production Approvals & Verification Precheck

**Document Date:** 21 November 2026  
**Auditor Role:** Principal Software Architect, Senior Full-Stack Engineer, SaaS Billing Specialist & AWS Infrastructure Engineer  
**Release Branch:** `release/wrmspro-parity-audit` (HEAD commit: `8f46f55`)  
**Target Production Branch:** `origin/main`  
**Current Release Verdict:** **READY AFTER SPECIFIC APPROVALS**

> [!CAUTION]
> **MANDATORY HOLD:** No automated or manual production changes, merges to `main`, or deployments should be executed until each specific approval item below is authorized by the project owner.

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
  2. Schedule credential rotation for AWS RDS PostgreSQL and Better Auth secret (detailed in Item 2).
  3. (Optional post-private): Run `git-filter-repo` to expunge historical commits in `src/lib/env.ts`.
- **Risk & Affected Services**: Zero application downtime for setting repository to private. AWS Amplify uses GitHub App authorization which persists seamlessly across public/private visibility changes.
- **Required Access**: GitHub repository Owner / Admin access.
- **Backup / Recovery**: Local Git checkpoints verified at `backup/wrmspro-pre-parity-audit-2026-11-21` and `wrmspro-untracked-backup-2026-11-21.zip`.
- **Rollback Procedure**: Can revert visibility to public in GitHub settings if needed.
- **Post-Change Verification**: `curl -s -o NUL -w "%{http_code}" https://github.com/wrms-pro/wrmspro` returns HTTP 404/302 when unauthenticated.

---

### 2. RDS Credential Dependencies & BETTER_AUTH_SECRET Rotation
- **Current Verified State**:
  - `scripts/generate-env.js` bakes `DATABASE_URL` and `BETTER_AUTH_SECRET` into `src/lib/env.ts` during Amplify deployment build.
  - **Confirmed Fact**: Changing environment variables in AWS Amplify Console does **not** update live running containers until a new Amplify build completes and deploys.
  - **Confirmed Fact**: Changing the RDS password directly in AWS RDS without an updated application build will immediately cause database connection failures (500 errors) across the live site.
- **Exact Proposed Change (Zero-Downtime Multi-User Rotation Procedure)**:
  1. Connect to PostgreSQL RDS `wrms-pro-db-sydney-v2` via admin console.
  2. Create a secondary production database role:
     ```sql
     CREATE ROLE wrms_app_v2 WITH LOGIN PASSWORD '<NEW_STRONG_PASSWORD>';
     GRANT ALL PRIVILEGES ON DATABASE postgres TO wrms_app_v2;
     GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO wrms_app_v2;
     GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO wrms_app_v2;
     ```
  3. Generate a new 64-character random string for `BETTER_AUTH_SECRET`:
     ```bash
     openssl rand -hex 32
     ```
  4. In AWS Amplify Console (`wrmspro-sydney`), update:
     - `DATABASE_URL`: `postgresql://wrms_app_v2:<NEW_STRONG_PASSWORD>@wrms-pro-db-sydney-v2.cvkaau6iuzbq.ap-southeast-2.rds.amazonaws.com:5432/postgres?schema=public&sslmode=require`
     - `BETTER_AUTH_SECRET`: `<NEW_SECRET>`
  5. Trigger a new Amplify deployment.
  6. Verify the new deployment connects cleanly and handles user sessions.
  7. After verification, decommission the old `postgres` master password in RDS.
- **Risk & Affected Services**:
  - Active user sessions signed with old `BETTER_AUTH_SECRET` will expire, requiring users to log in again upon their next request.
  - No database downtime or data loss occurs during multi-user role transition.
- **Required Access**: AWS RDS Console / psql connection string, AWS Amplify Console.
- **Backup / Recovery**: Automated RDS daily snapshots + point-in-time recovery (PITR) in Sydney.
- **Rollback Procedure**: Revert Amplify environment variables to previous `DATABASE_URL` and `BETTER_AUTH_SECRET`, then re-trigger build.
- **Post-Change Verification**:
  - `curl -f https://www.wrmspro.com.au/api/health` returns `{"status":"ok"}`.
  - Verify workshop sign-in at `https://www.wrmspro.com.au/auth/sign-in`.

---

### 3. Amplify Custom Domain & Route 53 Configuration for `app.wrmspro.com.au`
- **Current Verified State**:
  - AWS Amplify domain association for `wrmspro.com.au` (app `d52y314qk6bhe`) currently configures ONLY two subdomains:
    1. Apex `wrmspro.com.au` -> `d1srbl925fmf13.cloudfront.net`
    2. `www.wrmspro.com.au` -> `d1srbl925fmf13.cloudfront.net`
  - Subdomain `app.wrmspro.com.au` is **NOT configured in AWS Amplify** (`subDomains` list has no `"prefix": "app"`).
  - In Route 53 hosted zone `Z08111712QNBS16MPP55Z`, there is **no DNS record** for `app.wrmspro.com.au`.
  - Result: `https://app.wrmspro.com.au/` fails with NXDOMAIN.
- **Exact Proposed Change**:
  1. In AWS Amplify Console under `wrmspro-sydney` -> Domain management -> `wrmspro.com.au` -> **Manage subdomains**:
     - Add subdomain with prefix `app` pointing to branch `main`.
     - Save. Amplify will initiate ACM SSL certificate validation for `app.wrmspro.com.au` and output the designated CloudFront distribution target (e.g. `d1srbl925fmf13.cloudfront.net`).
  2. In AWS Route 53 (Hosted Zone `Z08111712QNBS16MPP55Z`):
     - Create a CNAME record:
       - **Record Name**: `app.wrmspro.com.au`
       - **Record Type**: `CNAME`
       - **Value / Target**: `d1srbl925fmf13.cloudfront.net.` (or the exact CloudFront distribution target indicated by Amplify)
       - **TTL**: 300 seconds
- **Risk & Affected Services**: Zero risk to apex domain `wrmspro.com.au` or `www.wrmspro.com.au`.
- **Required Access**: AWS Amplify Console, AWS Route 53 Console.
- **Backup / Recovery**: Existing Route 53 record sets exported and documented.
- **Rollback Procedure**: Remove the `app` CNAME record in Route 53 and remove the `app` subdomain in Amplify.
- **Post-Change Verification**:
  - `nslookup app.wrmspro.com.au` resolves to CloudFront.
  - `curl -I https://app.wrmspro.com.au/` returns HTTP 200 or 307 redirect to `/auth/sign-in` with valid SSL certificate.

---

### 4. Amplify Environment Variable Typo: `SMTP_SECURE`
- **Current Verified State**:
  - Amplify Console environment variables currently contain a malformed split key-value pair:
    `"Variable": "SMTP_SECURE"` and `"Value": "true"`
  - In `src/lib/email.ts` line 156: `process.env.SMTP_SECURE === "true"`.
  - In Amplify, `SMTP_PORT` is set to `"465"`.
  - When port is 465, `nodemailer` strictly requires `secure: true` (direct TLS). Because `process.env.SMTP_SECURE` is currently `undefined`, it evaluates to `false`, causing fallback SMTP connections on port 465 to hang or fail SSL handshake.
- **Exact Proposed Change**:
  1. In AWS Amplify Console -> App settings -> Environment variables:
     - Delete the split keys `"Variable"` and `"Value"`.
     - Add the valid variable:
       - **Key**: `SMTP_SECURE`
       - **Value**: `true`
  2. Save environment variables.
- **Risk & Affected Services**: Minimal. Improves reliability of password reset and transactional emails.
- **Required Access**: AWS Amplify Console.
- **Rollback Procedure**: Revert to previous setting.
- **Post-Change Verification**: Test password reset flow at `/auth/forgot-password`.

---

### 5. Multi-Instance Scaling & Production Blockers (Rule R10 & Phase 5)

| Subsystem | Current Verified State | Exact Findings & Risk | Production Recommendation |
| :--- | :--- | :--- | :--- |
| **Shared S3 Storage** | Verified. `STORAGE_DRIVER=s3`, `S3_BUCKET_NAME=wrms-pro-assets-sydney-tcga9x`, `S3_REGION=ap-southeast-2`. Implemented in `src/lib/storage/s3-driver.ts`. | Direct upload presigning and tenant-isolated paths (`<orgId>/<category>/<file>`) are active. Uploads scale seamlessly across multiple Amplify instances. | Retain current S3 driver configuration. Local disk driver remains available for offline development. |
| **Shared Rate Limiting** | Verified. Implemented in `src/lib/rate-limit.ts`. | **Confirmed Fact**: Rate limiting is **already database-backed** via PostgreSQL fixed-window rows with in-memory fallback. It does not solely rely on process memory. | The database-backed rate limiter coordinates correctly across multiple Amplify instances. Redis/ElastiCache is recommended only when public traffic exceeds 10,000 req/min. |
| **Cross-Instance Realtime** | Partial. Workboard uses `next-ws` WebSocket route and `notificationBus` (`EventEmitter`) in `src/app/api/protected/ws/route.ts`. | Events published on one Amplify container are not broadcast to clients connected to other containers without shared pub/sub. Furthermore, serverless Lambda instances terminate idle WebSockets. | Documented architecture: Workboard clients already feature automatic fallback and polling. For enterprise multi-instance realtime, deploy AWS API Gateway WebSocket or ElastiCache Redis Pub/Sub in future phase. |
| **`next-ws` Build Patching** | `amplify.yml` executes `npm install ... --ignore-scripts`. | The `prepare` script (`next-ws patch --yes`) is skipped on Amplify builds due to `--ignore-scripts`. If unpatched, Next.js does not invoke the `UPGRADE` handler. | Add `npx next-ws patch --yes` to `amplify.yml` build phase before `npm run build`. |

---

### 6. Marketing Self-Hosting vs README Contradiction (Rule R17)
- **Current Verified State**:
  - `README.md` (lines 20-30): Explicitly states WRMS Pro is proprietary software owned by Origo One, delivered as a cloud-hosted SaaS with **no self-hosted edition** and no distribution.
  - `src/app/(public)/page.tsx` (lines 168, 206, 841, 876, 882, 885): Marketing copy claims:
    *"Managed cloud or fully self-hosted — your call"*
    *"Deploy with Docker on your own server"*
    *"White-label your own platform name"*
    *"Full feature set — no plan restrictions"*
- **Exact Proposed Change**:
  - **Commercial Decision Required from Origo One Leadership**:
    - **Option A (Recommended for Cloud SaaS Launch)**: Remove Docker self-hosting and white-label claims from `src/app/(public)/page.tsx` to align with the cloud subscription business model and avoid customer disputes regarding self-hosted software availability.
    - **Option B (Dual Delivery)**: Maintain marketing claims, which requires packaging a self-hosted Docker Compose distribution, automated license key server, and offline license validator.
- **Risk & Affected Services**: Marketing clarity and customer trust.

---

### 7. External Integrations Implementation & Credentials Status
- **Core 9 Advertised Integrations Status:**
  - **NHTSA vPIC & RDW Open Data:** Fully functional built-in public registries (no credentials needed).
  - **RegCheck, Statens vegvesen & OpenAPI Automotive:** Fully implemented with dedicated adapters, error normalization, and Australian state rego support.
  - **Google Calendar, Microsoft 365, Zoom & QuickBooks Online:** Fully implemented with RFC 7636 PKCE OAuth 2.0 Web Server flows, 10% Australian GST & integer cents compliance, customer-safe join URLs, and dedicated configuration UI at `/settings/integrations/[id]`.
- **Pre-Release Action Required:** Platform developer app credentials must be registered in Google Cloud Console, Microsoft Entra ID, Zoom Marketplace, and Intuit Developer Portal (full instructions in `INTEGRATIONS_APPROVALS_REQUIRED.md`).
- **Unimplemented Third-Party Vendors (Xero, MYOB, Burson EzyParts):** Safely gated with clear documentation. No fake or simulated states are presented to users.

---

## Part 2. Final Pre-Release Checklist

| Step | Action Item | Target System | Pre-Requisite Approval | Status |
| :---: | :--- | :--- | :---: | :---: |
| **1** | Set GitHub repository visibility to **PRIVATE** | GitHub Settings | Required (Item 1) | **PENDING APPROVAL** |
| **2** | Add CNAME record for `app.wrmspro.com.au` | AWS Amplify & Route 53 | Required (Item 3) | **PENDING APPROVAL** |
| **3** | Fix `SMTP_SECURE="true"` environment variable | AWS Amplify Console | Required (Item 4) | **PENDING APPROVAL** |
| **4** | Execute zero-downtime RDS credential rotation | AWS RDS & Amplify Console | Required (Item 2) | **PENDING APPROVAL** |
| **5** | Resolve Self-Hosting marketing copy decision | Leadership Decision | Required (Item 6) | **PENDING APPROVAL** |
| **6** | Register OAuth apps for Google, M365, Zoom, QuickBooks | External Developer Consoles | Required (INTEGRATIONS_APPROVALS_REQUIRED.md) | **PENDING REGISTRATION** |
| **7** | Create reviewable Pull Request from `release/wrmspro-parity-audit` to `main` | GitHub PR | Authorized after 1-6 | **READY TO OPEN** |
| **8** | Trigger Amplify automated build and deployment | AWS Amplify (`main`) | Authorized after PR merge | **READY TO DEPLOY** |
| **9** | Post-deployment smoke test on live domains | `https://www.wrmspro.com.au/` | Deployment complete | **READY TO VERIFY** |
