# WRMS Pro — Database Architecture, Object Ownership & Row-Level Security Audit

**Audit Date:** 22 November 2026  
**Auditor Role:** PostgreSQL Security Architect & Senior Database Engineer  
**Release HEAD:** `843e1b3`  
**Reference Artifact:** `docs/database-catalog-export.json`  
**Isolated Test Suite:** `scripts/check-full-isolation.ts` & `scripts/test-real-schema-rls.ts`

---

## 1. Authoritative Catalog Reconciliation (84 Tables)
A fresh PostgreSQL 16 database was built from the complete 61-migration sequence via `scripts/build-disposable-db.ts`. The catalog export reveals:
- **Total Tables in Public Schema:** **84 tables** (83 application models + 1 `_prisma_migrations`).
- **RLS & FORCE RLS Protected Tables:** **71 tables**
  - Standard tenant tables carrying `organizationId`: 41 tables
  - Platform / Tenant dual-arm table (`audit_logs`): 1 table
  - Credential-scoped dual-arm tables: 3 tables (`organization_members`, `team_invitations`, `customer_sessions`)
  - Cascade child tables with parent-derived RLS: 26 tables
- **Platform / System Tables (No RLS):** **13 tables**
  - Better Auth root tables (6): `users`, `sessions`, `accounts`, `verifications`, `two_factor`, `passkeys`
  - Platform governance tables (6): `organizations`, `permissions`, `system_settings`, `subscription_plans`, `job_leases`, `rate_limit_counters`
  - Migration tracker (1): `_prisma_migrations`

---

## 2. Two-Role Least-Privilege Architecture

WRMS Pro enforces strict separation of concerns between deployment and runtime:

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
│  │ - No superuser rights needed  │   │ - SELECT, INSERT, UPDATE,    │  │
│  │                               │   │   DELETE on tables           │  │
│  │                               │   │ - USAGE, SELECT on sequences │  │
│  │                               │   │ - Owns ZERO tables           │  │
│  │                               │   │ - NO DDL permissions         │  │
│  │                               │   │ - Cannot inherit wrms_migrator│ │
│  └───────────────────────────────┘   └──────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

### The `ALTER SCHEMA OWNER` Trap:
In PostgreSQL, executing `ALTER SCHEMA public OWNER TO wrms_migrator;` transfers ownership of the **schema namespace only**, leaving existing tables owned by the executing superuser. To resolve this, WRMS Pro prepared an explicit dynamic PL/pgSQL ownership transfer loop in [APPROVALS_REQUIRED.md](file:///C:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/APPROVALS_REQUIRED.md) transferring all tables, sequences, views, and custom enums.

---

## 3. Full-Schema RLS Policy Architecture

### A. Cascade Child Tables Parent-Derived RLS (26 Tables)
Every dependent child table uses an `EXISTS` policy verifying that the parent record belongs to the active tenant:
```sql
CREATE POLICY service_parts_tenant_isolation ON public.service_parts
  FOR ALL TO wrms_app
  USING (
    EXISTS (
      SELECT 1 FROM public.service_records p
      WHERE p.id = service_parts."serviceRecordId"
        AND p."organizationId" = current_setting('app.current_organization', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.service_records p
      WHERE p.id = service_parts."serviceRecordId"
        AND p."organizationId" = current_setting('app.current_organization', true)
    )
  );
```

### B. Credential-Scoped Dual-Arm Policies on Excluded Tables (3 Tables)
1. `organization_members`: `"organizationId" = current_setting('app.current_organization', true) OR "userId" = current_setting('app.current_user_id', true)`.
2. `team_invitations`: `"organizationId" = current_setting('app.current_organization', true) OR token = current_setting('app.invitation_token', true)`.
3. `customer_sessions`: `"organizationId" = current_setting('app.current_organization', true) OR token = current_setting('app.customer_session_token', true)`.

---

## 4. Automated Regression Gate Evidence (`npm run check:full-isolation`)
```
================================================================
WRMS PRO — FULL-SCHEMA TENANT ISOLATION SECURITY GATE
================================================================
[1/5] Auditing RLS and FORCE RLS status for all 71 tables...
✓ All 71 tables have RLS and FORCE RLS active.
[2/5] Auditing active policies in pg_policies...
✓ All 71 tables have active policies registered in pg_policies.
[3/5] Verifying runtime role configuration in pg_roles...
Role wrms_app: rolsuper=false, rolbypassrls=false
✓ Runtime role least-privilege verified.
[4/5] Testing fail-closed behavior on uncontexted queries with unprivileged runtime role...
✓ All 8 sample tables fail closed with 0 rows on uncontexted access.
[5/5] Testing cross-tenant boundary rejection with unprivileged runtime role...
✓ Cross-tenant write successfully blocked with PostgreSQL 42501.
================================================================
SUCCESS: FULL-SCHEMA TENANT ISOLATION GATE PASSED (71/71 TABLES)
================================================================
```
