# WRMS Pro — Production Deployment, Cutover & Rollback Runbook

**Document Date:** 22 November 2026  
**Auditor Role:** AWS Infrastructure Engineer & Principal Release Manager  
**Release HEAD:** `843e1b3`  
**Target Environment:** AWS Amplify (`wrmspro-sydney`, `ap-southeast-2`) & AWS RDS PostgreSQL

---

## 1. Pre-Deployment Verification Checklist
Before initiating deployment:
- [x] All 251 test files pass (`npm test`, 3,655 tests).
- [x] TypeScript compilation passes (`npm run typecheck`, 0 errors).
- [x] Tenancy scoping verified (`npm run check:tenancy`, 0 violations).
- [x] Network in transaction verified (`npm run check:network-in-tx`, 0 violations).
- [x] Full-schema RLS regression gate passes (`npm run check:full-isolation`, 71/71 tables).
- [x] Release branch `release/wrmspro-parity-audit` is clean at HEAD `843e1b3`.

---

## 2. Step-by-Step Production Cutover Procedure

### Step 1: Secure GitHub Repository (Immediate)
1. Navigate to GitHub: `https://github.com/wrms-pro/wrmspro/settings`.
2. Scroll to **Danger Zone** -> **Change repository visibility**.
3. Select **Make private** and confirm.

### Step 2: Configure Route 53 Subdomain for `app.wrmspro.com.au`
1. In AWS Route 53 Console -> Hosted zones -> `wrmspro.com.au` (`Z08111712QNBS16MPP55Z`).
2. Click **Create record**:
   - **Record name:** `app`
   - **Record type:** `CNAME`
   - **Value:** `d1srbl925fmf13.cloudfront.net.`
   - **TTL:** `300` seconds
3. Verify DNS resolution: `nslookup app.wrmspro.com.au`.

### Step 3: Establish Two-Role Database Architecture in AWS RDS
1. In AWS RDS Console, open Query Editor or connect via `psql` as master superuser `postgres`.
2. Execute the role creation and dynamic object ownership transfer SQL defined in [APPROVALS_REQUIRED.md Line 40-101](file:///C:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/APPROVALS_REQUIRED.md#L40-L101).
3. Execute [full-schema-row-level-security.sql](file:///C:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/prisma/manual/full-schema-row-level-security.sql).
4. Verify role attributes:
   ```sql
   SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('wrms_migrator', 'wrms_app');
   ```
   *(Confirm: `wrms_app` has `rolsuper = false` and `rolbypassrls = false`)*.

### Step 4: Update Environment Variables in AWS Amplify
1. Navigate to AWS Amplify Console -> `wrmspro-sydney` -> **Environment variables**.
2. Delete malformed entries: Key `"Variable"` and Key `"Value"`.
3. Set / update:
   - `DATABASE_URL` = `postgresql://wrms_app:<STRONG_APP_PASSWORD>@wrms-pro-db-sydney-v2.cvkaau6iuzbq.ap-southeast-2.rds.amazonaws.com:5432/postgres?schema=public&sslmode=require`
   - `MIGRATION_DATABASE_URL` = `postgresql://wrms_migrator:<STRONG_MIGRATOR_PASSWORD>@wrms-pro-db-sydney-v2.cvkaau6iuzbq.ap-southeast-2.rds.amazonaws.com:5432/postgres?schema=public&sslmode=require`
   - `SMTP_SECURE` = `true`
   - `BETTER_AUTH_SECRET` = *(New 64-char hex secret)*
   - `STRIPE_SECRET_KEY` & `STRIPE_WEBHOOK_SECRET` = *(Rotated keys)*
4. Save environment variables.

### Step 5: Merge & Trigger Release Build
1. In local repository, fast-forward merge release branch into `main`:
   ```bash
   git checkout main
   git merge --ff-only release/wrmspro-parity-audit
   git push origin main
   ```
2. In AWS Amplify Console, trigger a build on branch `main`.
3. Monitor build phases: preBuild -> build -> postBuild.
4. Verify post-deploy health: `curl -f https://app.wrmspro.com.au/api/health`.

---

## 3. Rollback Procedure
If unexpected post-deployment anomalies occur:
1. **Application Rollback:** In AWS Amplify Console -> App `wrmspro-sydney` -> Redeploy previous Job `21` (1-click rollback, ~3 minutes).
2. **Database Rollback:** If RLS must be temporarily paused while troubleshooting:
   ```sql
   ALTER ROLE wrms_app BYPASSRLS;
   ```
   *(Restores previous bypass behavior without data changes)*.
