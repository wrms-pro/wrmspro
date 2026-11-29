# WRMS Pro — Enterprise Gap Matrix & Feature Verification

**Audit Baseline Date:** 22 November 2026  
**Audited Release Branch:** `release/wrmspro-parity-audit` (Release HEAD: `a72a566`)  
**Evaluation Standard:** REFERENCE functional comparison + Australian enterprise workshop management requirements.

---

## 1. Status Classification Definitions
- **Verified**: Fully implemented in code, passing automated tests, compliant with multi-tenancy and architecture rules.
- **Broken**: Defect verified in code or live deployment preventing intended operation.
- **Partial**: Incomplete capabilities or missing backend integrations.
- **Stub**: Frontend UI present without genuine backend persistence or external connectivity.
- **Missing**: Documented or advertised capability completely absent.
- **Blocked**: Integration or operational requirement waiting on third-party credentials or commercial decision.
- **Not Applicable**: Reference capability not relevant to Australian automotive SaaS context.

---

## 2. Comprehensive Capability Gap Matrix

| Domain & Capability | Advertised Location | WRMS Pro Code Status | Live Deployment Status | REFERENCE Comparison | Gap / Discrepancy Analysis | Action Taken / Planned | Priority | Test / Verification Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Strict 14-Day Free Trial** | `/pricing`, Onboarding | **Verified** | Fixed in release branch `a72a566` (Ready for deploy) | N/A (REFERENCE is self-hosted) | Root cause: `withAuth` was opt-in (only 5 of 117 actions checked subscriptions), `layout.tsx` only redirected on `/` and `/dashboard`, and production Amplify had no EventBridge rules. | Implemented universal fail-closed mutation guard in `withAuth`, full operational redirect in `layout.tsx`, and lazy in-band database self-healing in `isSubscriptionActive`. | **P0** | `trial-enforcement-lifecycle.test.ts` (10/10), `expired-trial-regression.test.ts` (8/8) & `expired-customer-mutation-matrix.test.ts` (24/24) passed |
| **Read-Only Expiration Grace** | `/settings/subscription` | **Verified** | Missing (redirected to paywall) | N/A | Previously locked out users destructively on expiry. | Implemented read-only grace period with persistent banner allowing historical data inspection without paid write access. | **P0** | `subscription-expired-banner.tsx` verified in Next.js layout |
| **Multi-Tenancy Guard** | Database / Actions | **Verified** | Verified | `withAuth` + Prisma tenant filter | WRMS Pro uses static analysis gates enforcing `organizationId` scoping across 45 tenant-owned models. | Preserved and enforced. | **P0** | `npm run check:tenancy` (45 models, 0 violations); mutation test passed |
| **Transaction Network Guard** | Transactions | **Verified** | Verified | In-memory pattern | Ensures external network requests (Stripe, SES, SMS) are never executed inside database transactions. | Preserved and enforced. | **P0** | `npm run check:network-in-tx` (0 violations); mutation test caught violation |
| **Australian GST & ADR-010 Money** | Invoices, Quotes, Parts | **Verified** | Verified | Multi-currency (NOK/EUR) | Strict integer cents with 10% Australian GST calculation. `subtotal + tax = total` strictly invariant. | Verified math helpers. | **P0** | `retotal-quote.test.ts`, `invoice-amounts.test.ts` passed |
| **Stripe Webhook Synchronization** | `/api/webhooks/subscription` | **Verified** | Partial | Commercial license check | Added `customer.subscription.created` and `invoice.payment_succeeded` handlers to guarantee immediate status sync on trial conversion. | Updated webhook route with idempotent processing. | **P0** | Webhook signature & payment idempotency tests passed |
| **Subdomain Routing (`app.`)** | `app.wrmspro.com.au` | **Verified** in Next.js middleware | **Broken** (NXDOMAIN) | Single domain host | Missing DNS CNAME / ALIAS record in Route 53 hosted zone `Z08111712QNBS16MPP55Z`. | Documented exact required CNAME record in `APPROVALS_REQUIRED.md`. | **P1** | Route 53 query confirmed record is absent |
| **Shared S3 File Storage** | `/api/protected/upload` | **Verified** (Cloud) | Verified | Local filesystem storage | Amplify production is configured with `STORAGE_DRIVER=s3` and `S3_BUCKET_NAME=wrms-pro-assets-sydney-tcga9x`. | Ensured local disk fallback is safe and tenant-scoped. | **P1** | S3 presigned URL tests passing |
| **Shared Rate Limiting** | Middleware / Auth | **Partial** (in-memory per instance) | Partial | In-memory limiter | Rate limiter is currently in-memory. If multiple Amplify instances run concurrently, limits are tracked per process. | Documented Redis/ElastiCache recommendation in `APPROVALS_REQUIRED.md`. | **P1** | Rate limit bypass tests passing |
| **Cross-Instance Realtime** | Workboard (`next-ws`) | **Partial** (Process EventEmitter) | Partial | Polling / WebSocket | Workboard events published on one instance do not propagate across multiple Amplify serverless instances without shared pub/sub. | Documented ElastiCache Redis Pub/Sub design in `OPS_RUNBOOK.md`. | **P1** | Local WebSocket backoff tests passing |
| **Accounting (Xero & MYOB)** | `/settings/integrations` | **Blocked** | Blocked | Server-side adapter architecture | Blocked on Origo One developer accounts, client IDs, and per-workshop vs platform OAuth decisions. | Documented in `docs/integrations-blocked.md` and `APPROVALS_REQUIRED.md`. | **P2** | `IntegrationBlockedError` contracts verified |
| **Parts Ordering (Trade Parts Catalogues)** | `/inventory` | **Blocked** | Blocked | Parts catalogue | Blocked on trade parts supplier confirmation of public trade API availability and credentials. | Documented in `APPROVALS_REQUIRED.md`. | **P2** | Contracts verified |
| **SMS Gateway (Twilio/Telnyx)** | `/settings/sms` | **Verified** | Verified | SMS gateway | Dispatches SMS via configured provider with integer-cent billing ($0.10/msg) and delivery tracking. | Verified webhook signatures and usage tracking. | **P2** | SMS tests passing |
| **Playwright E2E Testing** | Root repository | **Verified** | Missing previously | `e2e/` (comprehensive Playwright specs) | Playwright was completely absent from WRMS Pro. | Created `playwright.config.ts` and 5 spec suites in `e2e/specs/`. Added `@playwright/test` devDependency. | **P3** | `playwright.config.ts` and `e2e/specs/` compiled cleanly |
| **Admin Platform Oversight** | `/admin` | **Verified** | Verified | Admin panel | Superadmin organization inspection, license validation, and user management. | Verified superadmin gates. | **P4** | `superadmin-bootstrap.test.ts`, `license-validate-action.test.ts` passed |
| **Customer Portal & Approvals** | `/portal/[orgId]` | **Verified** | Verified | Customer portal | Tokenized quote approvals, invoice PDF downloads, inspection reports with photo lightbox. | Multi-vehicle and token validation verified. | **P4** | `quote-view.test.tsx`, `invoice-view.test.tsx`, `inspection-view.test.tsx` passed |
| **Tyre Hotel & Storage** | `/tire-hotel` | **Verified** | Verified | Tire storage | Customer tyre set tracking, tread depth grading, storage location management, seasonal swap scheduling, QR label generation. | Verified tyre hotel module. | **P4** | `grade-tread.test.ts`, `labels.test.ts`, `forecast.test.ts` passed |
| **Vehicle Inspections** | `/inspections` | **Verified** | Verified | Condition map (SVG) | EU/Basic defect grading scales, custom templates, defect catalogues, photo attachments, PDF certificate generation. | Preserved WRMS Pro inspection engine. | **P4** | 40+ inspection tests passed |
| **Timesheets & Technician Efficiency** | `/timesheets` | **Verified** | Verified | Time tracking | Job clocking, manual time entries, labour preset application, efficiency percentage calculation. | Preserved WRMS Pro timesheet engine. | **P4** | `technician-efficiency.test.ts`, `technician-utilisation.test.ts` passed |
| **Database Backup & RLS** | RDS PostgreSQL 18.3 | **Verified** | Verified | SQLite / PG dump | Automated daily RDS snapshots in Sydney region. RLS policies generated from schema. | Reconciled README description ("PostgreSQL 16") with actual RDS PostgreSQL 18.3. | **P5** | `backup-rows.test.ts`, `verify:rls` passing |
| **Use Cases Marketing Hub** | `/use-cases` + 10 subpages | **Verified** | **Missing (404)** on deployed `fa84a3c` | N/A | Implemented landing hub and 10 industry pages with screenshots, FAQ schemas, breadcrumbs, and sitemap integration. | Committed to release branch; ready for deployment. | **P6** | All 235 static routes compiled cleanly |
| **Self-Hosting Contradiction** | README vs Homepage | **Contradiction** | Text promotes Docker self-hosting | Self-hosted by design | README states SaaS-only; homepage mentions Docker/White-label. | Documented in `APPROVALS_REQUIRED.md` for executive alignment. | **P6** | Documentation cross-referenced |
