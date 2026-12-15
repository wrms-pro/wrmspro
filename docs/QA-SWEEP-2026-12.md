# WRMS Pro — QA Sweep & Production Recovery Log (December 2026)

- **Environment Audited:** `https://www.wrmspro.com.au` (AWS Amplify app `d52y314qk6bhe`, branch `main`, `ap-southeast-2`) + Production RDS `wrms-pro-db-sydney-v2` (PostgreSQL 16) + local verification suite
- **Code Commit Base:** `c543588` (`origin/main`) -> `fix/production-recovery-and-torqvoice-parity`

## 1. Automated Gate & Test Verification Results (Post Final Edit)

| Gate / Check | Command | Outcome | Observed Scope |
|---|---|---|---|
| TypeScript | `npm run typecheck` | PASS (`0`) | Full project `tsc --noEmit` |
| Biome Lint & Format | `npm run check` | PASS (`0`) | 1,629 files checked |
| Tenant Scoping | `npm run check:tenancy` | PASS (`0`) | 67 tenant-owned models, 0 violations |
| Tenant Escape | `npm run check:tenant-escape` | PASS (`0`) | 840 `withTenant` blocks across 266 files, 0 escapes |
| Network in Transaction | `npm run check:network-in-tx` | PASS (`0`) | 840 `withTenant` blocks across 266 files, 0 violations |
| Query Bounds | `npm run check:queries` | PASS (`0`) | 181 `findMany` calls on 70 growth models, 0 violations |
| Dependency Security | `npm run check:deps` | PASS (`0`) | 14 reviewed advisories, **0 unreviewed**, 6 Dockerfile pins |
| Migration Structure | `npm run check:drift` | PASS (`0`) | 68 migrations verified on disk |
| Environment Parity | `npm run check:env` | PASS (`0`) | Environment variables matched |
| RLS Policy Ledger | `npm run rls:policies -- --check` | PASS (`0`) | All 88 tenant tables covered |
| Unit & Integration Tests | `npm test` | PASS (`0`) | **329/329 files**, **4,238 passed**, **8 pre-existing skipped** (`rls-auth-e2e.test.ts` requires local Postgres superuser fixture) |
| Production Build | `npm run build` | PASS (`0`) | Next.js 16.3.6 (Turbopack), **256/256** static/dynamic routes compiled |

## 2. Production Database & Route Sweep Matrix

| Surface / Flow | Verification Method | Result | Notes |
|---|---|---|---|
| Production RDS (`wrms-pro-db-sydney-v2`) | `npx prisma migrate deploy` + `npx prisma migrate status` | FIXED & VERIFIED | Applied 3 pending migrations (`20261203120000`, `20261203130000`, `20261215120000`); schema now up to date |
| `GET /api/health` | Live HTTPS `curl` | PASS | `status: "ok"`, `database: "ok"`, `migrations: "ok"` |
| Public Marketing & Legal Routes (`/`, `/pricing`, `/use-cases`, `/blog`, `/contact`) | Live Playwright Chromium | PASS | Loaded cleanly with zero WRMS Pro JS console errors (only Cloudflare Turnstile widget iframe logs on form pages) |
| Auth Redirect Protection (`/work-orders` unauthenticated) | Live Playwright Chromium | PASS | Redirected cleanly to `/auth/sign-in` without `"Something went wrong saving that"` error overlay |
| Read Error Classification & Offline Queue (`e2e/specs/read-resilience.spec.ts`, `error-taxonomy.test.ts`, `resilience-integration.test.ts`) | Unit/Integration (Vitest) | PASS | Verified read errors use load copy (never `"saving"`), `X-Request-Id` `WR-XXXXXX` correlation, 401 refresh -> `/login`, offline `202 pendingSync` |
| Accept Less Invoice Settlement (`#714`) | Unit + Component UI (`accept-less.test.ts`, `payments-accept-less.test.tsx`) + `translation-parity.test.ts` + `no-float-money-arithmetic.test.ts` | PASS | Exact `Money` integer/decimal math, 10% GST recomputation, locked/cancelled/belowPaid/notLess guards, 12-locale parity |
| Quote Supplier Block & Share Print Hardening (`#725`, `#729`) | Unit + Component (`quote-supplier-print.test.tsx`) | PASS | `@page { margin: 10mm }`, `print:hidden` chrome, `https://www.wrmspro.com.au` footer URLs, `QuotePDF`/`quote-view` supplier block, `getSupplierWorkOrderLayout()` |
| Money Reconciliation Audit (`npm run reconcile:money`) | Read-only run against live RDS | P2 FINDING (Exit `1`) | Audited 19 service records & 7 quotes (`0` unstored totals; `9` pre-existing field drift items across 2 sample service records and quote `QT-1003` — preserved untouched per zero-data-mutation rule) |
| Authenticated Owner Click-Through (`infinitewithbikash@gmail.com`) | Live Chrome / Playwright | BLOCKED | Needs active Chrome DevTools debugging session (`DevToolsActivePort`) or owner credentials (not stored locally) to walk authenticated routes interactively |

## 3. Defect Register & Resolution Status

| ID | Severity | Component / Area | Description | Status |
|---|---|---|---|---|
| `QA-001` | **P0** | Production RDS (`wrms-pro-db-sydney-v2`) | Production DB lacked 3 Prisma migrations (`invoice_locking_shop_fee_snapshots`, `purge_legacy_blog_posts`, `idempotency_and_instance_heartbeat`), breaking `ServiceRecord` / `Quote` implicit selects and reporting `migrations: out_of_sync` | **Fixed** (`prisma migrate deploy` + `amplify.yml` pre-build migrate gate) |
| `QA-002` | **P0** | Global Error Mapping (`with-auth.ts`, `errors.ts`, read actions) | Minified server callbacks without explicit `readOnly: true` defaulted to `'write'`, displaying `"Something went wrong saving that"` on read routes | **Fixed** (typed `READ_FAILED` taxonomy + `CORE_SERVICE_RECORD_SELECT` / `CORE_QUOTE_SELECT` + `WR-XXXXXX` correlation) |
| `QA-003` | **P1** | `package.json` Dependency Overrides | Upstream security advisories on `dompurify`, `effect`, `glob`, `unzipper`, `minimatch` | **Fixed** (`#728` overrides installed, `check:deps` unreviewed: `0`) |
| `QA-004` | **P1** | Share Views (`invoice-view.tsx`, `quote-view.tsx`, `inspection-view.tsx`) | Print included interactive buttons/banners without `@page` margin rules and linked legacy `https://wrms.com` | **Fixed** (`#729` `print:hidden` + `globals.css` `@page { margin: 10mm }` + `https://www.wrmspro.com.au`) |
| `QA-005` | **P1** | Quotes (`QuotePDF.tsx`, `quote-view.tsx`) | `bank_account` supplier section was unhandled on quotes; bank account exposure needed explicit opt-in | **Fixed** (`#725` `QuoteSupplier` section + `getSupplierWorkOrderLayout()`) |
| `QA-006` | **P2** | Seed / Sample Records (`ServiceRecord` samples + `QT-1003`) | `reconcile:money` detected 9 pre-existing field drift values on 2 sample service records (0 lines vs stored totals) and `QT-1003` (`1320.00` vs `764.50` line sum) | **Open (Preserved)** — intentionally untouched to respect zero production data destruction; triage via non-destructive admin backfill if desired |
| `QA-007` | **P2** | Bilingual Arabic / User Locale (`#723`) | Upstream PR `#723` adds RTL document layout + user DB column | **Deferred** — documented in `docs/operations/known-limits.md` |
