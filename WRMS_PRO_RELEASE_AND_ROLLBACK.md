# WRMS Pro — Release and Rollback Plan

**Target Release:** v2.4.0 (Enterprise Parity & Trial Enforcement Release)  
**Release Branch:** `release/wrmspro-parity-audit` (Release HEAD: `2ebf5f0`)  
**Base Commit:** `fa84a3cf0eb63733e5bb7ff728bc5a6e5aa4a3bd`  
**Target Upstream:** `origin/main`  

---

## 1. Release Commits Summary
1. `027cc7a`: `feat(billing): enforce strict 14-day trial, protect mutations with requireActiveSubscription, and update cron sweep`
   - Fixed `planForSubscription` to strictly drop expired trials to `free` at day 14 (`now >= graceDeadline`).
   - Extended cron sweep `expireLocalTrial` to process local onboarding trials.
   - Protected server actions with `requireActiveSubscription` / `SubscriptionExpiredError`.
   - Preserved read-only historical data access with `subscription-expired-banner.tsx`.
   - Added `trial-enforcement-lifecycle.test.ts` (10 tests).
2. `38a9dd9`: `feat(marketing): add Use Cases hub and 10 industry subpages with screenshots and SEO metadata`
   - Added `Use Cases` to public header, mobile drawer, and footer navigation.
   - Created `/use-cases` hub and 10 dedicated subpages with real screenshots, workflows, and FAQs.
   - Integrated all routes into `sitemap.ts`.
3. `35ecaf1`: `test(e2e): introduce Playwright E2E test framework and update dependency audit policy`
   - Added `@playwright/test` devDependency and `playwright.config.ts`.
   - Added E2E specs for trial lifecycle, customer portal, bookings, invoices, and use cases.
   - Updated dependency audit allowlist in `scripts/check-dependencies.ts`.
4. `3c7bae6`: `feat(integrations): implement 9 core vehicle, calendar, video and accounting integrations with OAuth 2.0 PKCE and 10% AUD GST`
   - Cleanroom implementation of NHTSA, RDW, RegCheck, Statens vegvesen, OpenAPI Automotive, Google Calendar, Microsoft 365, Zoom, and QuickBooks Online.
5. `8f46f55`: `docs(integrations): add gap matrix, setup guide, test evidence, support matrix, operations runbook, and updated approvals required`
6. `8f8bb19`: `fix(security): separate migration and runtime roles with NOBYPASSRLS, harden tax calculation, and update audit reports`
   - Separated `wrms_migrator` (DDL owner) and `wrms_app` (DML only, `NOBYPASSRLS`).
   - Added flexible tax calculations in QuickBooks sync.
   - Updated email transport to default to port 465 `secure: true`.
   - Patched `amplify.yml` with `npx next-ws patch --yes`.
7. `2ebf5f0`: `docs(audit): finalize database object ownership, RLS verification, and release clearance`
   - Produced catalog inventory of all 84 database tables (reconciling 45 tenant tables, 41 standard policies, 1 audit policy, 3 excluded tables).
   - Documented dynamic PL/pgSQL ownership transfer loop avoiding `ALTER SCHEMA OWNER` trap.
   - Executed isolated database test suite proving `NOBYPASSRLS`, `FORCE RLS`, and 9 isolation cases.
   - Investigated the 3 excluded tables and reconciled the 10 unconverted sites into 3 pre-switch migration blockers.
8. `2026-11-27`: `fix(billing): resolve 14-day trial expiration bug, harden subscription webhooks & finalize QA audit`
   - Implemented `downgradeExpiredSubscription` ensuring free tier downgrade (`status: 'canceled'`, `planId: 'plan_free'`, `license.plan: 'free'`).
   - Audited and updated `requireActiveSubscription` guard to synchronously verify `currentPeriodEnd < new Date()` and downgrade lapsed trials before throwing `SubscriptionExpiredError`.
   - Updated `DashboardLayout` to trigger database self-healing downgrade upon access and redirect to `/settings/subscription`.
   - Hardened `customer.subscription.updated` in both `/api/webhooks/subscription` and `/api/webhooks/stripe` to handle trials ending without payment (`canceled`, `unpaid`, `past_due`, `incomplete_expired`).
   - Created automated audit script `scripts/final-qa-audit.ts` (100% passed across health, public routes, and protected redirect gates).
   - Added `src/__tests__/compliance/australian-compliance.test.ts` (12/12 passed) and `src/__tests__/features/subscription/trial-webhook-downgrade.test.ts` (4/4 passed).
   - Confirmed 0 TypeScript errors (`tsc --noEmit`), 0 Biome linter errors across all 1,491 files, and verified 88/88 tenant tables under `wrms_app_full` RLS (NOBYPASSRLS).

---

## 2. Database Migrations & Impact
- **Migrations Added**: Zero new database migrations required. Existing 54-migration chain preserved intact.
- **Data Preservation**: Zero customer accounts, organizations, vehicles, invoices, or financial records deleted or modified destructively.
- **Two-Role Database Rollout**:
  - Run the SQL script from `APPROVALS_REQUIRED.md` in AWS RDS Console.
  - Updates `public` schema object ownership to `wrms_migrator`.
  - Grants DML permissions and default privileges to `wrms_app`.
  - Sets `FORCE ROW LEVEL SECURITY` on all 42 tenant tables.

---

## 3. Production Deployment Checklist
1. **BLK-03 — Mandatory Live RDS Migration Deploy (`npx prisma migrate deploy`):**
   - **CRITICAL:** `npx prisma migrate deploy` MUST be executed against the live production AWS RDS instance using the **RDS master / `wrms_migrator` DDL role** BEFORE routing live traffic to any build containing new Prisma schema columns (for example `20261203120000_invoice_locking_shop_fee_snapshots` adding `shopFeeAmount`, `lockedAt`, `sentAt`, `designId` on `service_records`/`quotes`, and `20261203130000_purge_legacy_blog_posts`).
   - Do NOT rely on `wrms_app` (DML-only) to run migrations. Verify `/api/health` returns `"migrations": "ok"` and server logs show zero `MIGRATIONS_OUT_OF_SYNC` warnings.
2. Review pull request from `release/wrmspro-parity-audit` into `main`.
2. Confirm GitHub repository privacy is set to **Private** (Approval Item 1).
3. Complete the three pre-switch migration blockers:
   - Backfill `organizationId` into active Stripe subscription metadata (BLK-17).
   - Update workshop SMS webhook URLs to include `?org=...` (BLK-18).
   - Wrap `db.role.findUnique` in `cached-session.ts` inside `withTenant` or add policy arm (BLK-19).
4. Execute database two-role and ownership transfer SQL in AWS RDS Console (Approval Item 2).
5. Configure Route 53 CNAME record for `app.wrmspro.com.au` pointing to `d1srbl925fmf13.cloudfront.net.` (Approval Item 3).
6. Rotate credentials in AWS Amplify Console: `DATABASE_URL` (to `wrms_app`), `BETTER_AUTH_SECRET`, Stripe keys, and `SMTP_SECURE="true"` (Approval Items 4 & 5).
7. Merge pull request into `main`.
8. Monitor AWS Amplify deployment for `wrmspro-sydney` (`d52y314qk6bhe`).
9. Execute live smoke tests:
   - Check `/api/health` returns HTTP 200.
   - Check `https://www.wrmspro.com.au/use-cases` renders cleanly.
   - Check `https://www.wrmspro.com.au/pricing` displays Australian plans ($85, $115, $150, $250).
   - Check customer portal login and invoice retrieval.

---

## 4. Emergency Rollback Plan
In the event that an issue arises during deployment:
1. **Immediate Amplify Rollback**:
   - In AWS Amplify Console under `wrmspro-sydney` > `main` > Deployments:
   - Select previous successful deployment Job ID `21` (commit `fa84a3c`) and click **Redeploy this version**.
   - Estimated rollback time: < 2 minutes.
2. **Git Rollback**:
   - Revert merge commit on `main`:
     ```bash
     git revert -m 1 <merge-commit-sha>
     git push origin main
     ```
3. **Database Reversal**:
   - If runtime role `wrms_app` encounters permission issues, point `DATABASE_URL` in Amplify back to `wrms_migrator` or master role while resolving permissions:
     ```sql
     -- Revert table ownership to postgres if needed
     DO $$
     DECLARE r RECORD;
     BEGIN
       FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
         EXECUTE 'ALTER TABLE public.' || quote_ident(r.tablename) || ' OWNER TO postgres;';
       END LOOP;
     END $$;
     ```

---

## 5. Dashboard Resilience & Admin-Only AI Blog Automation Updates (`fix/dashboard-resilience-and-admin-blog-rbac`)
- **Mission 1 (Dashboard Resilience & Empty State):**
  - Every query inside `src/app/(authenticated)/dashboard/page.tsx` runs through `safeDashboardRead()` independently (no shared Postgres transaction poisoning across heterogeneous cards), returning `{ ok: false, code: 'READ_FAILED', refId }` with structured logs and clean zero/empty fallbacks rather than throwing into `dashboard/error.tsx`.
  - `src/app/(authenticated)/dashboard/error.tsx` triggers `router.refresh()` + `reset()` inside `startTransition` on **Try again** and preserves `error.digest` for genuine boundary failures.
  - `/api/health` runs `checkRequiredSchemaColumns()` and emits `MIGRATIONS_OUT_OF_SYNC` warning without crashing while reporting `migrations: 'ok' | 'out_of_sync'`.
- **Mission 2 (AI Blog Automation Admin-Only Relocation & RBAC):**
  - Removed `/settings/blog` and all references from Workshop Settings (`/settings/integrations`, `settingsPages.ts`, `settingsPageIcons.ts`, `page-header.tsx`, `messages/*/settings.json`).
  - Relocated AI Blog Automation UI exclusively to `/admin/blog/automation` + REST API `/api/admin/blog-automation`, strictly guarded server-side via `isPlatformBlogAutomationAdmin()` (`isSuperAdmin || role === 'admin'`).
  - Dedicated `Blogger` staff continue managing blog articles at `/admin/blog` (`canAccessAdminBlogContent`) but receive `403 Forbidden` on `/admin/blog/automation`, automation server actions, and `/api/admin/blog-automation`. Workshop Owners, Staff, Customers, and Anonymous callers are rejected cleanly.
  - Credentials stay AES-256-GCM encrypted (`enc:v1:...`), `SECRET_MASK`-redacted on reads, `withTenant`-scoped, demo-guarded, and scheduled at `0 6 * * *` (`Australia/Sydney`).
- **Mission 3 (Final Contact Centralisation, Phone Integration & Rebrand Sweep):**
  - Centralised WRMS Pro contact details in `src/lib/site-contact.ts` (`SITE_CONTACT`: `support@wrmspro.com.au`, `0434 930 437`, `tel:+61434930437`, `100 George Street, Sydney NSW 2000, Australia`, `Monday – Friday`, `8:00 AM – 5:00 PM`, `AEST/AEDT (Australia/Sydney)`) with `src/lib/company.ts` aliasing `SITE_CONTACT`.
  - Refactored public pages & footers (`/` landing, `/contact`, `/pricing`, `/privacy`, `/terms`, `/use-cases`, `/blog`, `/blog/[slug]`), docs feedback (`Feedback`), `src/lib/support.ts`, `src/lib/seo.ts` JSON-LD schemas (`telephone: +61434930437`), and `content/docs/resources/support.mdx` to consume/align with `SITE_CONTACT`.
  - Removed `"Come say hello at our HQ."`, replaced old `(02) 9138 1894` phone and `(PST)` timezone with Australian Sydney hours, and corrected `"X-WRMS Pro-Signature"` to `"X-WRMS-Signature"` across all 12 `messages/*/settings.json` locale files.
  - Verified with `src/__tests__/lib/site-contact-and-rebrand.test.ts`.
- **Mission 4 (AI Blog Automation HTTP 429 Backoff, Distributed Concurrency Lock & Australian SEO Prompt):**
  - Implemented exponential backoff with jitter (`2s`, `4s`, `8s`, max `3` retries) and OpenAI rate-limit header parsing (`x-ratelimit-remaining-*`, `x-ratelimit-reset-*`, `retry-after`) in `src/features/blog/Lib/dailyBlogQueue.ts`.
  - Added distributed `job_leases` + in-process concurrency lock and 15-second manual/retry cooldown emitting `WRMS_PRO_ERR_429_INTERNAL` vs upstream `WRMS_PRO_ERR_429_OPENAI` in execution history and `/api/admin/blog-automation` HTTP `429` responses.
  - Upgraded `WRMS_BLOG_AI_SYSTEM_PROMPT` (`gpt-4o-mini`) to enforce Australian English, `logbook servicing`, `ATO GST invoices`, `4WD suspension`, `fleet maintenance`, `Digital Vehicle Inspection (DVI)`, ACL statutory warranty references, `<160` char meta description, and 3–4 H2 subheadings.
  - Updated `content/docs/administration/blog.mdx` with rate-limit docs, OpenAI Tier guidance, and multi-click warning.
