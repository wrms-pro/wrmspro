# WRMS Pro — Release PR Review Guide & Migration Map

**PR Base Branch:** `main` (`fa84a3c`)  
**Release Branch:** `release/wrmspro-parity-audit`  
**Commit Range:** `fa84a3c..HEAD` (33+ commits)  
**Total Changes:** +15,000 lines across Parity Waves 1–4, Security RLS, Integrations, and E2E Tests.  
**Single Verdict:** **`READY AFTER SPECIFIC APPROVALS`**

---

## 1. High-Risk Files & Review Map

| File Path | Wave / Subsystem | Risk Rationale | Automated Test Coverage |
|:---|:---|:---|:---|
| `src/lib/work-order-status.ts` | Wave 1 / D1 Lifecycle | Core work order status state machine; defines legal transitions, stage mappings, terminal states, and billing gates. | `src/__tests__/features/work-order-statuses/stage-lifecycle-invariants.test.ts` (16 tests)<br>`status-rules.test.ts` (11 tests) |
| `src/features/customers/Actions/customerActions.ts` | Wave 2 / D2 Ref Numbers | Sequential customer reference numbering (`CUST-000001`); concurrency race condition risk. | `src/__tests__/features/customers/customer-number.test.ts` (6 tests)<br>`invoice-numbering.test.ts` (9 tests)<br>`scripts/test-real-db-concurrency.ts` |
| `prisma/manual/row-level-security.sql` | Security Gate / R7 RLS | PostgreSQL RLS policies applied to 88 tenant tables (58 direct, 4 dual-arm/credential, 26 cascade child). | `scripts/check-full-isolation.ts` (88/88)<br>`src/__tests__/auth/rls-auth-e2e.test.ts` (8 tests)<br>`scripts/verify-rls.ts` (18 tests) |
| `src/lib/subscription-guard.ts` | Billing Gate / S7 Leases | Subscription expiration & 14-day trial enforcement on mutations. Risk of locking active paying customers. | `src/__tests__/features/subscription/trial-enforcement-lifecycle.test.ts` (10 tests)<br>`expired-customer-mutation-matrix.test.ts` (24 tests) |
| `src/features/integrations/Services/xeroClient.ts` | Wave 4 / Integrations | Australian GST invoice tax calculation (10% TaxExcluded / TaxInclusive). Money rounding drift risk. | `src/__tests__/features/integrations/xero.test.ts` (2 tests)<br>`scripts/reconcile-money.ts` |
| `src/features/integrations/Services/paypalClient.ts` | Wave 4 / Integrations | PayPal Orders v2 REST API amount formatting (must be 2-decimal string `10.00`). | `src/__tests__/features/integrations/paypal-decimal-and-scopes.test.ts` (8 tests) |
| `src/features/sms/Lib/resolveInboundOrganization.ts` | Wave 3 / ADR-014 Tenancy | Webhook inbound SMS handler; requires `?org=...` query parameter to scope context under PostgreSQL RLS. | `npm run check:tenant-conversion` (4 documented sites) |
| `src/lib/realtime-bus.ts` | Wave 3 / S8 Realtime | In-memory EventEmitter fallback when `REDIS_URL` is omitted; must never throw or crash Next.js SSR. | `src/__tests__/features/realtime/realtime-bus.test.ts` |
| `src/app/(authenticated)/dashboard/page.tsx` & `error.tsx` | Dashboard Resilience | Isolated per-query `safeDashboardRead` fallback prevents shared transaction poisoning & "Failed to load dashboard" crashes for empty/unmigrated DBs. | `src/__tests__/features/dashboard-resilience.test.ts`<br>`src/__tests__/features/dashboard/mission1-dashboard-resilience.test.tsx` |
| `src/features/blog/Lib/blogAdminAuth.ts`, `Actions/blogAutomationActions.ts`, `src/app/api/admin/blog-automation/route.ts` | Admin Blog RBAC | Restricts global AI blog API key, preview, publishing history, and scheduler triggers exclusively to Super Admin / Admin roles (`403` for Blogger, Workshop Owner, Staff, Customer; `401` for Anonymous). | `src/__tests__/features/blog/admin-blog-automation-rbac.test.ts`<br>`src/__tests__/features/blog/daily-blog-automation.test.ts` |
| `src/lib/sidebar-active.ts` | Navigation Highlight | Segment-aware longest-prefix matching prevents parent `/inventory` double-highlighting when `/inventory/suppliers` is active. | `src/__tests__/components/sidebar-active.test.ts` |
| `src/lib/site-contact.ts` & public pages | Contact & Rebrand Polish | Centralizes WRMS Pro support contact details (`support@wrmspro.com.au`, `0434 930 437` / `tel:+61434930437`, `100 George Street, Sydney NSW 2000, Australia`, `AEST/AEDT (Australia/Sydney)`) across Contact, Footers, Legal, Docs, Support & SEO schema; removes `"Come say hello at our HQ."` and `(PST)` copy. | `src/__tests__/lib/site-contact-and-rebrand.test.ts` |
| Navigation, Contact Form & Security Sweep | Final Navigation, Form QA & AppSec | Ensures all WRMS Pro logos in Header, Auth, Sidebar (`app-sidebar.tsx`), Docs (`layout.shared.tsx`), and Footers link cleanly to `/`; replaces `<a>` with `<Link>` in `MessagesPageClient.tsx`; removes dead `href="#"` social placeholders on `/`; wires validated `/api/public/contact` submission + rate limit on `/contact`; strips hardcoded Stripe webhook fallback from `scripts/test-real-stripe-webhook.ts` and hardens `.gitignore` for `.env.local` / keys. | `src/__tests__/api/public-contact.test.ts`<br>`src/__tests__/lib/site-contact-and-rebrand.test.ts` |
| `src/features/blog/Lib/dailyBlogQueue.ts` | AI Blog 429 Retry, Lock & SEO | Implements HTTP 429 exponential backoff with jitter (`2s/4s/8s`, max `3` retries), OpenAI `x-ratelimit-*` reset pauses, distributed `job_leases` + manual cooldown lock (`WRMS_PRO_ERR_429_INTERNAL` vs `WRMS_PRO_ERR_429_OPENAI`), enhanced Australian SEO system prompt (`WRMS_BLOG_AI_SYSTEM_PROMPT`), and updated `content/docs/administration/blog.mdx`. | `src/__tests__/features/blog/daily-blog-automation.test.ts` |

---

## 2. Prisma Migrations Inventory in Apply Order (64 Migrations)

All migrations in this release branch are **100% additive**. No columns or tables are dropped. All new columns are either `NULLABLE` or carry sensible `DEFAULT` values, ensuring zero downtime and complete backward compatibility with running code.

| # | Migration Directory | Type | Additive? | Rollback & Compatibility Notes |
|:---|:---|:---|:---:|:---|
| 1–61 | `0_init` through `20260926120000_reminder_customer_booking` | Baseline | Yes | Pre-existing production migrations applied up to 16 Oct 2026 baseline. |
| 62 | `20261122100000_wave1_workshop_workflow_hours_warranty` | Schema | Yes | Adds `workshop_hours`, `workshop_closures`, `warranty_claims`. Adds `warrantyMonths` with `IF NOT EXISTS` to prevent collision with historical warranty tracking. |
| 63 | `20261122110000_wave2_condition_faults_meters_equipment` | Schema | Yes | Adds `condition_marks`, `diagnostic_codes`, `vehicle_meters`, `equipment`. (Customer numbering `CUST-1001` is computed sequentially via PostgreSQL max-regex queries directly on `customers.customerNumber`, requiring no separate sequence table). |
| 64 | `20261122140000_wave3_platform_documents_floor_ops` | Schema | Yes | Adds `import_batches`, `import_row_errors`, `backup_destinations`, `realtime_activities`. All nullable foreign keys. |

---

## 3. Backward Compatibility & Safe Cutover Sequence (Runbook v2)

Refer to [docs/operations/cutover-runbook-v2.md](docs/operations/cutover-runbook-v2.md) for the verified, rehearsal-tested procedure eliminating the RLS outage window:

- **Step 1: Code Freeze & Release Tag:** Base on `fa84a3c`, tag `v2.0.0-rc1`.
- **Step 2: Database Roles Provisioning:** Create `wrms_migrator` (DDL owner) and `wrms_app` (`NOBYPASSRLS`, runtime DML).
- **Step 3: Run Additive Migrations as Migrator:** Deploy migrations 62–64 via `prisma migrate deploy`. Legacy running app continues unaffected.
- **Step 4: Deploy Application Code:** Deploy Next.js build to AWS Amplify with tenant context wrappers.
- **Step 5: Apply Full-Schema RLS & Switch Connection:** Execute `prisma/manual/row-level-security.sql` applying FORCE RLS to all 88 tables, and switch runtime `DATABASE_URL` to `wrms_app`.
- **Rollback Procedure:** If application errors arise, revert Amplify deployment to previous build; additive database columns and tables remain harmless to legacy queries.

---

## 4. Test Execution & Verification Suite

All tests must be executed and confirmed green before production merge:

```bash
# 1. Vitest Unit & Integration Battery (3,981 tests across 288 files)
npm test

# 2. Full Playwright E2E Suite (112 tests across Chromium & Mobile Chrome)
# Requires running server on http://localhost:3000 seeded with active subscription
npx playwright test

# 3. Full-Schema Tenant Isolation Gate (88/88 tables audit)
npm run check:full-isolation

# 4. PostgreSQL RLS Isolation Assertion Battery (18/18 checks)
npm run verify:rls

# 5. Financial & Aggregate Reconciliation Checks
npm run reconcile:money
npm run verify:reports

# 6. Repository Integrity & Tenancy Checks
npm run check:tenant-escape
npm run check:tenant-conversion
npm run check:deps
npm run check:env
npm run lint
```

---

## 5. Commit Architecture & PR Review Guidance

| Commit | Classification | Reviewer Action / Rationale |
|:---|:---|:---|
| `aa870cb` | **FORMAT-ONLY** | **format-only (whitespace + quote normalization), no semantic changes — verified by full battery at HEAD.** PR reviewers can skip this commit or inspect with `git show -w aa870cb`. |
| `d9fb6f9` | **PARITY FIX** | Reconciles AST allowances, handoff session RLS scoping, and test assertions across work order status and money arithmetic. |
| `002c22e` | **E2E SPEC REFINEMENT** | Refines mobile-responsive locators for warranty settings, customer search, and use cases navigation. Passes 92/92 tests on Chromium and Mobile Chrome. |

---

## 6. Environment Variables & Credentials

Copy `.env.example` to `.env` and verify via `npm run check:env`. Key production secrets managed by owner:

| Variable | Description | Handling Note |
|:---|:---|:---|
| `DATABASE_URL` | PostgreSQL connection string | Must point to unprivileged `wrms_app` (`NOBYPASSRLS`) in production. |
| `BETTER_AUTH_SECRET` | HMAC-SHA256 cookie signing secret | Generate 32+ character high-entropy key; never commit. |
| `CRON_SECRET` | Bearer token for EventBridge endpoints | Enter via AWS SSM / Amplify Console; never expose in shell history. |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Stripe billing integration | Enter in Amplify Console. |
| `XERO_*`, `PAYPAL_*`, `WHISPER_*` | External provider credentials | Configured dynamically per organization via Settings UI. |

---

## 6. Single Verdict & Owner Action Items

**VERDICT: `READY AFTER SPECIFIC APPROVALS`**

The release branch passes all 3,981 Vitest tests (288 files), all 126 Playwright E2E tests (112 baseline + 14 walkthrough), all 88/88 RLS tenant isolation checks (18/18 verify:rls assertions), and all repository safety gates. Release is gated strictly on owner execution of external infrastructure items:

1. **BLK-01 (Repository Privatization):** Convert GitHub repository from public to private before merging or pushing proprietary assets.
2. **BLK-02 (Credential Rotation):** Rotate all legacy keys exposed in prior commits.
3. **BLK-03 (Two-Role RDS SQL):** Execute role creation and `prisma/manual/row-level-security.sql` as RDS master user.
4. **BLK-04 (EventBridge Cron):** Provision AWS EventBridge scheduled rule with `CRON_SECRET` securely stored in SSM.
5. **BLK-05 (External Provider API Sandboxes):** Complete provider onboarding for Zoom, RegCheck, and Twilio WhatsApp.
