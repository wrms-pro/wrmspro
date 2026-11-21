# WRMS Pro — Security, Multi-Tenancy & Database Audit

**Audit Date:** 21 November 2026  
**Auditor Role:** Principal Software Architect, Senior Full-Stack Engineer, Database Security Auditor & AWS Infrastructure Engineer  
**Release Branch:** `release/wrmspro-parity-audit` (Release HEAD: `fcfc687`)  
**Scope:** PostgreSQL schema, Prisma migrations, multi-tenancy, Row-Level Security (RLS), role separation, secret exposure, and backup durability.  

---

## 1. Database Architecture & Principle of Least Privilege

### Two-Role Database Architecture (Separation of DDL and DML)
To eliminate administrative privilege escalation and adhere strictly to least-privilege security standards, WRMS Pro defines a two-role database model:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        PostgreSQL RDS Cluster                          │
│                                                                        │
│  ┌───────────────────────────────┐   ┌──────────────────────────────┐  │
│  │   wrms_migrator (DDL Owner)   │   │     wrms_app (Runtime DML)   │  │
│  ├───────────────────────────────┤   ├──────────────────────────────┤  │
│  │ - Owns public schema & tables │   │ - NOSUPERUSER                │  │
│  │ - Runs: prisma migrate deploy │   │ - NOCREATEDB / NOCREATEROLE  │  │
│  │ - CREATE, ALTER, DROP tables  │   │ - NOBYPASSRLS (Mandatory)    │  │
│  │ - ENABLE/FORCE RLS & policies │   │ - CONNECT ON DATABASE        │  │
│  │ - Sets ALTER DEFAULT PRIVS    │   │ - USAGE ON SCHEMA public     │  │
│  │                               │   │ - SELECT, INSERT, UPDATE,    │  │
│  │                               │   │   DELETE on tables           │  │
│  │                               │   │ - USAGE, SELECT on sequences │  │
│  │                               │   │ - NO DDL permissions         │  │
│  └───────────────────────────────┘   └──────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

#### 1. Migration Owner Role (`wrms_migrator` / DDL Role)
- **Purpose:** Used exclusively during CI/CD build and deployment phases to run `npx prisma migrate deploy` and apply additive schema changes.
- **Privileges:**
  - `USAGE, CREATE ON SCHEMA public`
  - Ownership of all 45 tenant-owned tables and sequences.
  - Grants future DML access to `wrms_app` via default privileges:
    ```sql
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO wrms_app;
    ```

#### 2. Runtime Application Role (`wrms_app` / DML Role)
- **Purpose:** Used exclusively by live Next.js application servers and SSR tasks via `DATABASE_URL`.
- **Hardened Attributes:** `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`.
- **Absolute Prohibition on `BYPASSRLS`:**
  - `BYPASSRLS` is strictly prohibited on the application role.
  - Tenant isolation is authoritatively enforced both at the application layer (`withTenant`) and at the PostgreSQL database engine layer via Row-Level Security.

---

## 2. Row-Level Security (RLS) & Tenant Isolation Engine

### RLS Policy Architecture (`prisma/manual/row-level-security.sql`)
1. **Force RLS on All Tenant Tables:**
   ```sql
   ALTER TABLE "<table_name>" ENABLE ROW LEVEL SECURITY;
   ALTER TABLE "<table_name>" FORCE ROW LEVEL SECURITY;
   ```
2. **Tenant Policy Definition:**
   ```sql
   CREATE POLICY "<table_name>_tenant_isolation" ON "<table_name>"
     USING ("organizationId" = current_setting('app.current_organization', true))
     WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
   ```
3. **Transaction-Scoped Tenant Context Binding:**
   Within every `withTenant(organizationId, async (tx) => ...)`, the transaction executes:
   ```sql
   SET LOCAL "app.current_organization" = '<organizationId>';
   ```
   `SET LOCAL` binds the tenant context exclusively to the lifetime of the transaction block. When connections return to the pool, the setting automatically reverts upon `COMMIT` or `ROLLBACK`, eliminating cross-tenant leakage.

### Cross-Tenant Verification Evidence (`scripts/verify-rls.ts`)
The automated verification suite establishes:
1. **Own Row Visibility:** Tenant A reading with `app.current_organization = 'org_a'` sees its own rows.
2. **Cross-Tenant Isolation:** Tenant A querying for Tenant B's rows returns **0 rows**.
3. **Write Protection (`WITH CHECK`):** Tenant A attempting to insert a row with `organizationId = 'org_b'` throws an immediate `42501 new row violates row-level security policy` error.
4. **Unscoped Connection Protection:** Connections where `app.current_organization` is not set see **0 rows**.
5. **Mutation Isolation:** An unqualified `UPDATE` or `DELETE` executed by Tenant A affects only Tenant A's records.

---

## 3. Secret Exposure Audit & Triage (Rule R2)

- **Repository Visibility:** `https://github.com/wrms-pro/wrmspro.git` is currently **PUBLIC** (HTTP 200).
- **Historical Git History Findings:**
  - Commits `58a75db`, `974bcda`, `e5ba684`, and `3f5a8f6` on `origin/main` historically contained hardcoded RDS credentials in `src/lib/env.ts` and `scripts/baseline-db.js`.
  - The working tree on release branch `release/wrmspro-parity-audit` is clean (`src/lib/env.ts` exports `export const generatedEnv = {}`).
- **Mandatory Pre-Release Remediation Protocol:**
  1. Set GitHub repository to **PRIVATE** in GitHub Settings -> Danger Zone.
  2. Provision `wrms_migrator` and `wrms_app` roles in RDS using the hardened SQL.
  3. Rotate `BETTER_AUTH_SECRET`, Stripe Restricted API keys, Stripe Webhook Signing Secret, and SMTP passwords in AWS Amplify Console.
  4. Decommission the old `postgres` master password after 24 hours of stable metrics.

---

## 4. Multi-Instance Durability & Automated Backups

- **AWS RDS Automated Backups:** Continuous daily snapshots with 7-day retention in Sydney (`ap-southeast-2`). KMS encryption enabled.
- **Shared Storage:** `STORAGE_DRIVER=s3` backed by `wrms-pro-assets-sydney-tcga9x` in `ap-southeast-2` ensures direct presigned uploads and tenant-isolated asset storage across multiple instances.
- **Shared Rate Limiting:** Database-backed via PostgreSQL fixed-window rows (`RateLimit` model) in `src/lib/rate-limit.ts` coordinates across instances.

---

## 5. Security Gates & Static Analysis Evidence

```
====================================================================================================
WRMS PRO SECURITY GATES EXECUTION EVIDENCE
====================================================================================================
1. Tenant Scoping Gate (npm run check:tenancy):
   - Checked 45 tenant-owned models across src/
   - Scoped by organizationId: 827
   - Scoped by capability token: 12
   - Scoped by enclosing org check: 212
   - Violations found: 0 (No unscoped queries)

2. Transaction Network Safety Gate (npm run check:network-in-tx):
   - Checked 713 withTenant blocks across 230 files
   - Violations found: 0 (Zero external network calls inside database transactions)

3. Tenant Conversion RLS Readiness (npm run check:tenant-conversion):
   - 1181 of 1191 sites in tenant transactions (99%)
   - All module client queries registered with explicit architectural reasons (Exit Code 0)

4. Dependency Vulnerability Audit (npm run check:deps):
   - High / Critical production vulnerabilities: 0 unreviewed (13 accepted)
====================================================================================================
```
