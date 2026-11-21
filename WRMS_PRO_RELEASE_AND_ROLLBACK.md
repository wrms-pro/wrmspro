# WRMS Pro — Release and Rollback Plan

**Target Release:** v2.4.0 (Enterprise Parity & Trial Enforcement Release)  
**Release Branch:** `release/wrmspro-parity-audit` (Release HEAD: `8f8bb19`)  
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
1. Review pull request from `release/wrmspro-parity-audit` into `main`.
2. Confirm GitHub repository privacy is set to **Private** (Approval Item 1).
3. Execute database two-role and ownership transfer SQL in AWS RDS Console (Approval Item 2).
4. Configure Route 53 CNAME record for `app.wrmspro.com.au` pointing to `d1srbl925fmf13.cloudfront.net.` (Approval Item 3).
5. Rotate credentials in AWS Amplify Console: `DATABASE_URL` (to `wrms_app`), `BETTER_AUTH_SECRET`, Stripe keys, and `SMTP_SECURE="true"` (Approval Items 4 & 5).
6. Merge pull request into `main`.
7. Monitor AWS Amplify deployment for `wrmspro-sydney` (`d52y314qk6bhe`).
8. Execute live smoke tests:
   - Check `/api/health` returns HTTP 200.
   - Check `https://www.wrmspro.com.au/use-cases` renders cleanly.
   - Check `https://www.wrmspro.com.au/pricing` displays Australian plans ($85, $115, $150, $250).
   - Check customer portal login and invoice retrieval.

---

## 4. Emergency Rollback Plan
In the unlikely event that a production blocker is encountered:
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
   - If runtime role `wrms_app` encounters permission issues, temporarily point `DATABASE_URL` back to the migration owner or master role while resolving permissions:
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
