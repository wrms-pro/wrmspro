# WRMS Pro — Security, Multi-Tenancy & Database Audit

**Audit Date:** 21 November 2026  
**Auditor Role:** Database Security Auditor & AWS Infrastructure Engineer  
**Scope:** PostgreSQL schema, Prisma migrations, multi-tenancy, Row-Level Security (RLS), secret exposure, and backup durability.

---

## 1. Database & Schema Architecture
- **Engine**: AWS RDS PostgreSQL 18.3 (`ap-southeast-2` Sydney region).
- **ORM**: Prisma 7.10 with `@prisma/adapter-pg` driver adapter.
- **Multi-Tenancy (ADR-001 & ADR-013)**:
  - 45 models are tenant-owned, each containing an indexed `organizationId` foreign key.
  - Multi-tenancy is enforced by static code analysis gates (`check:tenancy` and `check:tenant-escape`).
  - Scrutiny across 150 `findMany` calls on 55 growth models confirmed 0 unbounded reads.
- **Additive Migrations (Rule R6)**:
  - Verified 54-migration chain.
  - Zero destructive schema modifications or drop-column migrations applied.
  - Production deployments strictly execute `npx prisma migrate deploy`.

---

## 2. Row-Level Security (RLS)
- **Policy Definition**: `prisma/rls_policies.sql`.
- **Policy Enforcement**: `ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY; ALTER TABLE <table_name> FORCE ROW LEVEL SECURITY;`.
- **Tenant Context Variable**: Policies filter rows against `current_setting('app.current_organization_id', true)`.
- **Verification**: Verified by `scripts/verify-rls.ts`, which validates that an unprivileged database connection cannot read or write data across organizational boundaries.

---

## 3. Secret Exposure Audit & Triage (Rule R2)
- **Repository Visibility**: `https://github.com/wrms-pro/wrmspro.git` is **PUBLIC** (HTTP 200).
- **Git History Findings**:
  - Commits `58a75db`, `974bcda`, `e5ba684`, and `3f5a8f6` historically contained hardcoded RDS credentials in `src/lib/env.ts` and `scripts/baseline-db.js`.
  - Current working tree in `release/wrmspro-parity-audit` is clean (`generatedEnv = {}`).
- **Remediation Action Items (Documented in APPROVALS_REQUIRED.md)**:
  1. Immediately set the GitHub repository to **PRIVATE**.
  2. Rotate the RDS master password for `wrms-pro-db-sydney-v2`.
  3. Rotate `BETTER_AUTH_SECRET`, `STRIPE_WEBHOOK_SECRET`, and Stripe Live API keys in AWS Amplify and Stripe Dashboard.
  4. Expunge historical commits via `git-filter-repo` once the repository is private.

---

## 4. Durability & Automated Backups
- **AWS RDS Snapshots**: Automated daily snapshots enabled with 7-day retention in Sydney (`ap-southeast-2`). Storage is encrypted using AWS KMS.
- **Application Backup Export**:
  - Located at `/api/protected/backup/export`.
  - Serializes organization data and uploaded attachments into a ZIP archive.
  - Documented known limit: Archive is built in-memory; streaming ZIP generation is scheduled for scaling in `OPS_RUNBOOK.md`.

---

## 5. Security Gates & Mutation Test Evidence
1. **Tenant Scoping Gate (`check:tenancy`)**:
   - 45 models checked. 0 violations found.
   - **Mutation Test**: Planted unscoped query `db.vehicle.findMany()`. Gate immediately failed with exit code 1. Reverted; gate returned to exit code 0.
2. **Network Call in Transaction Gate (`check:network-in-tx`)**:
   - 700 withTenant blocks checked. 0 violations found.
   - **Mutation Test**: Planted `await fetch('https://api.example.com')` inside `withTenant`. Gate caught violation with exit code 1. Reverted; gate returned to exit code 0.
