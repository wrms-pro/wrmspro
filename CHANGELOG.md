# WRMS Pro — Changelog

All notable changes to the WRMS Pro repository and application are documented in this file.

## [v2.12.0] - 2026-12-16 (Blog Cron Resilience, Custom Roles Polish, Board-Only Technicians, Integrations Platform & Trial Proof)

### Fixed
- **Blog Daily Auto-Publish Reliability (`.github/workflows/blog-cron.yml`, `src/app/api/cron/publish-blog/route.ts`, `src/features/blog/Lib/dailyBlogQueue.ts`)**: Replaced silent `exit 0` on missing `CRON_SECRET` in GitHub Actions with explicit error check, ensured `/api/cron/publish-blog` enforces `401` on missing/invalid secrets across all environments, both promotes due scheduled posts (`scheduledFor <= now`) and triggers daily AI generation within an `18s` gateway budget, and short-circuits `insufficient_quota` `429` errors immediately instead of timing out the Amplify Lambda gateway (`504`).
- **Integration Detail Secret Isolation (`src/app/(authenticated)/settings/integrations/[id]/page.tsx`, `src/lib/secret-settings.ts`, `src/features/integrations/Actions/integrationActions.ts`)**: Stopped passing unmasked credentials to Client Components; all secrets (`*key`, `*secret`, `*token`, `*password`, `*refreshToken`) are decrypted server-side only, masked via `SECRET_MASK`, and persisted via AES-256-GCM vault sealing + `appSetting` encryption without clobbering untouched masked fields.

### Added & Ported (ELv2 — `docs/legal/third-party-software.md`)
- **Custom Roles Matrix Polish & Standard Role Seeding (`src/features/team/Lib/standardRoles.ts`, `src/features/team/Actions/createStandardRoles.ts`, `src/app/(authenticated)/settings/roles/roles-settings.tsx`)**: Added per-module `All / View Only / Read & Write / None` quick-presets, one-click `"Create the standard roles"` seeding (`Bookkeeper`, `Service advisor`, `Technician`), and `"No role"` card matching `UNASSIGNED_MEMBER_ACCESS = 'none'`.
- **On-Board-Only Technicians & `"Give them the app"` (`prisma/migrations/20261216140000_board_technician_and_integrations_platform`, `src/features/team/Actions/boardOnlyTechnician.ts`, `src/app/(authenticated)/settings/team/team-settings.tsx`, `src/features/team/Actions/acceptInvitation.ts`)**: Added `Technician.phone` and `TeamInvitation.technicianId` so mechanics appear on the Work Board with `"No account"` (without consuming plan seats) and can be invited via email + SMS (`"Give them the app"`), automatically linking their `Technician.userId` on invite acceptance.
- **Integrations Connectors Platform Core (`src/features/integrations/Lib/{vault,oauthPlatform,http,connections,jobs,platformTypes}.ts`, `src/app/api/integrations/[id]/oauth/{start,callback}/route.ts`, `src/lib/cron/integration-jobs.ts`)**: Added RLS-isolated `integration_connections`, `integration_links`, `integration_jobs`, and `integration_logs` tables, AES-256-GCM vault sealing, server-computed OAuth 2.0 router, lock-guarded OAuth token refresh + 429/5xx HTTP retry client outside DB transactions, background job queue with backoff `[60, 300, 1800, 7200, 21600]` & dead-lettering, keyset cursor-paged Activity Logs viewer, `"Read more ->"` `/docs` links, `checkcardetails`, `openlaborproject` (US coverage caveat), `local-folder` (self-hosted), and regional disclaimers on non-Australian registries/payment schemes.

### Verified
- **14-Day Trial Expiration & Webhook Proof (`src/__tests__/features/trial/trial-expiration-and-webhook.test.ts`, `e2e/specs/trial-lifecycle.spec.ts`)**: Verified `now + 13d` stays active (`starter`), `now + 14d + 1min` fails closed (`free`, zero grace) refusing new operational writes while redirecting authenticated UI routes to `/settings/subscription` (never `404`), and verified Stripe `checkout.session.completed` (`trialing -> active`) and `customer.subscription.deleted` (`-> canceled / plan_free`).

## [v2.11.0] - 2026-12-16 (Clean-State Onboarding, AWS Cost Audit, Blog Automation & TorqVoice Parity)

### Clean-State Onboarding & Demo Isolation (Phase 1)
- **Strict Clean-State Onboarding (`src/lib/ensure-demo-user.ts`, `src/instrumentation.ts`, `messages/en/onboarding.json`)**: Gated `ensureDemoUser()` and `startDemoResetCron()` strictly behind `isDemoMode` (with explicit `{ allowWhenDisabled: true }` opt-in only for local seeding), updated onboarding step copy to `"Add your first customer"`, and added `"seed:dev": "npx tsx prisma/seed_dummy_data.ts"` to `package.json`. Existing customer workshops remain untouched.

### AWS Cost Audit & FinOps Report (Phase 2)
- **Live AWS Cost Breakdown (`docs/operations/aws-costs.md`)**: Audited November 2026 (`$24.26` RDS `wrms-pro-db-sydney-v2` compute + storage + excess snapshot backups; `$7.47` Amplify; `$3.60` VPC Public IPv4) and December 1–16 MTD (`corewave-staging-cluster` ECS/ELB attribution separated from WRMS Pro spend), with optimization ROI and 10/50/100 workshop projections.

### Blog Automation Fix (Phase 3F)
- **Scheduler Registration & Due-Post Promotion (`src/cronTasks.ts`, `src/instrumentation.ts`, `src/lib/blog.ts`, `.github/workflows/blog-cron.yml`)**: Exported and started `publishBlogCron()`, updated `getPosts`/`getPost` to auto-promote due `scheduled` articles (`scheduledFor <= now`), and added a zero-cost GitHub Actions cron backup hitting `POST /api/cron/publish-blog` daily at `20:00 UTC` (`06:00 AEST`).

### Ported TorqVoice Parity Features (Phase 3A–3E — ELv2 Attributed)
- **Team Member Enrollment (`src/features/team/`)**: Added seat usage summaries (`memberSeats.ts`, `getMemberSeats.ts`), single-click pending invitation resend with token rotation and 7-day extension (`resendInvitation.ts`), and inline team settings UI controls.
- **Customer Portal Themes, Branding & Toggles (`src/features/portal/Lib/theme.ts`, `portalLook.server.ts`, `CustomerPortalSettings.tsx`, `PortalShell.tsx`, `PortalLanding.tsx`, `src/app/globals.css`)**: Added 5 portal theme presets (`daylight`, `garage`, `print`, `editorial`, `colour`), custom hex accent colour picker with WCAG contrast selection (`onAccentFor`), opening hours visibility toggle, service request email alert toggle, portal messages toggle, and stored tyres visibility toggle (`PORTAL_SHOW_TIRES`).
- **Share Link Expiry & Management (`prisma/migrations/20261216120000_share_link_expiry`, `prisma/manual/rollback-20261216120000.sql`, `src/lib/share-expiry.ts`, `src/lib/share-link.server.ts`, `src/features/share-links/`, `src/app/(authenticated)/settings/share-links/`, `src/app/(public)/share/`, `src/app/api/public/share/`)**: Added per-kind workshop expiry rules (`never`, `afterSharing`, `afterPayment`), searchable active/expired share-link manager with per-document expiry overrides and bulk revocation, `FRESH_SHARE_LINK` reset on revoke, and public link/PDF/payment expiry enforcement (`ShareLinkExpiredCard` / HTTP `410`).
- **Workshop & Tyre Hotel Enhancements (`src/features/vehicles/Lib/workOrderTitle.ts`, `src/features/vehicles/Lib/createDraftRecord.ts`, `workshop-settings.tsx`, `tire-hotel-settings.tsx`)**: Added configurable work order title template tokens (`{order_number}`, `{license_plate}`, `{customer_name}`, `{vehicle}`, `{service_type}`) with Australian example preview, and synced 12-locale translation files (`messages/*`).

## [v2.10.0] - 2026-12-16 (Production RDS Recovery, Amplify Migration Gate & Upstream Parity)

### Recovered & Guarded
- **Live Production RDS Schema Synchronized**: Applied pending Prisma migrations (`20261203120000_invoice_locking_shop_fee_snapshots`, `20261203130000_purge_legacy_blog_posts`, `20261215120000_idempotency_and_instance_heartbeat`) to `wrms-pro-db-sydney-v2` (`ap-southeast-2`), restoring `GET /api/health` to `status: "ok"`, `database: "ok"`, `migrations: "ok"`.
- **Amplify Pre-Build Drift Guard (`amplify.yml`)**: Runs `npx prisma migrate deploy` before `npm run build` whenever `DATABASE_URL` is configured so future deploys fail loudly rather than serving schema-drifted code.

### Added & Ported (ELv2 — `docs/legal/third-party-software.md`)
- **Security Dependency Overrides (`#728`)**: Pinned `dompurify@^3.5.1`, `effect@^3.22.1`, `glob@^14.0.6`, `unzipper@^0.12.4`, and `minimatch@^11.0.8` in `package.json`; `npm run check:deps` passes with zero unreviewed advisories.
- **Accept Less Partial Invoice Settlement (`#714`)**: Added `acceptLessTotals`, `acceptLessPayment` (with `withTenant`, `FOR UPDATE` row lock, `assertInvoiceEditable`, `lockInvoiceIfPaidInFull`, and Australian GST recomputation), `PaymentsSection` inline settlement UI + quiet link, and translations across all 12 locales.
- **Share-View Print Formatting & Brand Link Fix (`#729`)**: Added `@page { margin: 10mm; }` in `src/app/globals.css`, `print:hidden` / `print:shadow-none` classes across shared invoice, quote, and inspection views, and updated footer brand links from legacy `https://wrms.com` to `https://www.wrmspro.com.au`.
- **Quote Supplier Block & Supplier Work-Order Layout Preset (`#725`)**: Added `QuoteSupplier` rendering (`bank_account` section) to `QuotePDF.tsx` and `quote-view.tsx` (printing company, ABN, and contact info by default; optional bank account + quote number reference when enabled) plus `getSupplierWorkOrderLayout()` in `src/features/settings/Schema/invoiceLayoutSchema.ts`.
- **Intentional Deferral (`#723`)**: Recorded deferral of bilingual Arabic / per-user locale migration in `docs/operations/known-limits.md`.

## [v2.9.0] - 2026-12-15 (Read Resilience, Typed Error Taxonomy, Request Correlation, Idempotency & Deploy Safety)

### Fixed
- **Read Routes No Longer Report `"Something went wrong saving that"` (`src/lib/schema-safe-select.ts`, `src/features/vehicles/Actions/vehicleActions.ts`, `src/features/vehicles/Actions/serviceActions.ts`, `src/features/quotes/Actions/quoteActions.ts`)**:
  - Root cause: Production RDS lacked migration `20261203120000_invoice_locking_shop_fee_snapshots`, causing implicit-column `serviceRecord`/`quote` queries (`P2022`) while `withAuth` misclassified minified callbacks without `readOnly: true` as `'write'`.
  - Added `CORE_SERVICE_RECORD_SELECT`, `CORE_QUOTE_SELECT`, `P2022` schema-drift fallback, and explicit `readOnly: true` + `actionName` on core read actions (`/vehicles/[id]`, `/work-orders`, quotes).

### Added & Hardened
- **Typed Error Taxonomy (`src/lib/error-taxonomy.ts`, `src/components/read-error-fallback.tsx`)**: Mapped failures cleanly across `READ_FAILED`, `SAVE_FAILED`, `AUTH_EXPIRED`, `OFFLINE`, `SERVER_ERROR`, and `NOT_FOUND` with operation-honest messaging and inline skeleton -> retry state.
- **End-to-End `WR-XXXXXX` Server Correlation (`src/lib/request-id.ts`, `src/proxy.ts`, `src/lib/api-error.ts`, `src/lib/with-auth.ts`, `docs/support/error-quotes.md`)**: Every request carries and echoes `X-Request-Id: WR-XXXXXX`; all 4xx/5xx server failures log structured JSON `{ requestId, route, orgId, userId, errorClass, statusCode, stackRef }`.
- **Resilient Fetch, 401 Silent Refresh & Offline Queue (`src/lib/resilient-fetch.ts`, `src/lib/offline-queue.ts`, `src/components/connection-status.tsx`, `src/app/(public)/login/page.tsx`)**: Exponential backoff retries (max 3) on reads, single silent session refresh + retry on 401 before redirecting to `/login?returnTo=...`, and non-blocking `"pending sync"` badge for offline/failed-replay writes.
- **Mutation Idempotency & Single-Instance Guard (`prisma/migrations/20261215120000_idempotency_and_instance_heartbeat`, `prisma/manual/rollback-20261215120000.sql`, `src/lib/idempotency.ts`, `src/lib/instance-guard.ts`)**: Additive RLS-protected `idempotency_records` deduplication wired into protected writes (`POST /api/protected/support`), `instance_heartbeats` boot/health guard logging `CRITICAL` if `activeCount > 1`, plus `scripts/check-migration-sync.ts` and `scripts/post-deploy-smoke.ts` CI/deploy safety gates.

## [v2.8.0] - 2026-11-29 (Revert Public Demo to Previous Onboarding Flow, Blog to Admin Only & Account Settings Parity)

### Changed & Restored
- **Revert Public Demo Entry Points & Restore Previous Navigation**:
  - Removed the public "See Live Demo" outline button from public navigation headers ([`src/app/(public)/auth-buttons.tsx`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/app/(public)/auth-buttons.tsx)), restoring clean "Sign in" and "Get started" CTAs.
  - Restored hero secondary CTA in [`src/app/(public)/page.tsx`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/app/(public)/page.tsx) to `{ href: '/pricing', label: 'See pricing' }` when `NEXT_PUBLIC_DEMO_URL` is unset, and removed public demo link from mobile navigation drawer.
  - Removed `<DemoBanner isDemo={isDemoMode} />` from the public root layout ([`src/app/layout.tsx`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/app/layout.tsx)).
  - Hardened [`src/hooks/use-demo-readonly.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/hooks/use-demo-readonly.ts) so authenticated users in regular (non-demo) organizations are never flagged as demo users even if stale cookies linger.

- **Onboarding Flow Verification (Isolated Demo Data vs Clean State)**:
  - Preserved and verified the 5-step onboarding wizard in [`src/features/onboarding/Components/OnboardingWizard.tsx`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/features/onboarding/Components/OnboardingWizard.tsx): Welcome → Workshop Name → Data Choice (Sample Data vs Clean State) → Plan Selection → Provisioning.
  - Confirmed `seedSampleData()` in [`src/features/onboarding/Actions/provisionOnboarding.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/features/onboarding/Actions/provisionOnboarding.ts) generates isolated workshop records (vehicles, customers, service records, suppliers, inventory, labor presets) strictly scoped to the newly provisioned `organizationId`.
  - Verified that users selecting "Clean state" get a pristine workshop without sample records.

- **Account Settings Parity (Active Sessions Management)**:
  - Added active session tracking, inspection, and revocation across all account types (paying, trial, admin) in [`src/app/(authenticated)/settings/account/account-settings.tsx`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/app/(authenticated)/settings/account/account-settings.tsx).
  - Created [`src/features/settings/Lib/userAgent.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/features/settings/Lib/userAgent.ts) providing user-agent parsing into OS, browser, device type, and icon.
  - Implemented `listUserSessions()`, `revokeUserSession(sessionId)`, and `revokeOtherUserSessions()` in [`src/features/settings/Actions/accountActions.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/features/settings/Actions/accountActions.ts), securely querying `db.session` strictly scoped to the authenticated caller (`userId`).
  - Added Active Sessions AppCard in account settings displaying device icons, browser/OS information, IP address, formatted last active timestamps, "Current device" badge, per-session revocation, and "Revoke all other sessions" button.
  - Documented session revocation in [`src/__tests__/lib/unpermissioned-actions.test.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/__tests__/lib/unpermissioned-actions.test.ts).

- **Relocate Blog Management Exclusively to Admin Panel & Day-One Automation**:
  - Removed `blogItems` navigation from standard workshop sidebar ([`src/components/app-sidebar.tsx`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/components/app-sidebar.tsx)).
  - Added Blog management link and description to the central Admin navigation ([`src/app/(authenticated)/admin/admin-nav.tsx`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/app/(authenticated)/admin/admin-nav.tsx)), synced across all 12 localization files (`messages/*/admin.json`) with clean UTF-8.
  - Implemented Admin Blog pages under [`src/app/(authenticated)/admin/blog/page.tsx`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/app/(authenticated)/admin/blog/page.tsx) and [`src/app/(authenticated)/admin/blog/edit/[id]/page.tsx`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/app/(authenticated)/admin/blog/edit/[id]/page.tsx).
  - Replaced legacy `/blog-admin` paths with server-side 308 redirects to `/admin/blog`.
  - Updated blog editor cancel/save links, blogger redirect logic in `layout.tsx`, and command palette shortcuts (`registry.ts`) to `/admin/blog`.
  - Enforced server-side admin authorization (`assertAdminBlogAccess()`) on all blog mutation actions in [`src/features/blog/Actions/blogActions.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/features/blog/Actions/blogActions.ts).
  - Implemented Day-One automated welcome blog post publication (`autoPublishDayOneBlogPost`) invoked during workshop provisioning in [`src/features/onboarding/Actions/provisionOnboarding.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/features/onboarding/Actions/provisionOnboarding.ts).

- **Tests & Verification**:
  - Added unit test suites [`src/__tests__/features/settings/account-sessions.test.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/__tests__/features/settings/account-sessions.test.ts) (7 passed) and [`src/__tests__/features/admin/blog-admin-parity.test.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/__tests__/features/admin/blog-admin-parity.test.ts) (7 passed).
  - Validated Prisma schema (`npx prisma validate` - Passed).
  - Validated TypeScript (`npx tsc --noEmit` - 0 errors).
  - Validated Biome check (`npx biome check .` - 1,575 files checked, 0 errors).
  - Completed full Next.js production build (`npm run build` - 254 static & dynamic routes generated with exit code 0).

## [v2.7.1] - 2026-11-29 (Demo Workshop Rename to "Demo WRMS Workshop")

### Changed
- **Demo Workshop Name Update**:
  - Confirmed official live demo workshop name: `"Demo WRMS Workshop"` associated with demo account `demo@wrms-pro.com` and demo organization `cmmh0vczm0000oiyan37vuyqf`.
  - Updated demo workshop name to `"Demo WRMS Workshop"` across the entire application:
    - Updated `DEMO_ORG_NAME` in [`src/lib/ensure-demo-user.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/lib/ensure-demo-user.ts) so application boot and `/api/demo/login` automatically syncs the database record.
    - Updated `DEMO_ORG_NAME`, `workshop.name`, portal description, and notification templates in [`scripts/seed-demo.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/scripts/seed-demo.ts).
    - Updated `DEMO_ORG_NAME` in [`prisma/seed_dummy_data.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/prisma/seed_dummy_data.ts).
    - Added targeted fail-closed database update scripts: [`scripts/rename-demo-workshop.sql`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/scripts/rename-demo-workshop.sql) and [`scripts/rename-demo-workshop.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/scripts/rename-demo-workshop.ts).
    - Updated test specifications in [`src/__tests__/features/demo/demo-seeding-and-safety.test.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/__tests__/features/demo/demo-seeding-and-safety.test.ts) and [`src/__tests__/features/dashboard-resilience.test.ts`](file:///c:/Users/yadav/Downloads/wrms/wrms-pro/wrms-pro/src/__tests__/features/dashboard-resilience.test.ts).
  - Preserved 100% of existing demo and production data, workshop IDs (`cmmh0vczm0000oiyan37vuyqf`), user IDs (`IqcAL6GKoedJNO8Xi6UJkCM5YZqgS9uU`), credentials, vehicles, work orders, customers, and other workshops' data.

## [v2.7.0] - 2026-11-29 (Production-Grade Read-Only Live Demo & Amplify Build Fix)

### Added & Hardened
- **AWS Amplify Build Hang Fix (`amplify.yml`)**:
  - Updated `npx next-ws patch --yes` to `timeout 30 npx next-ws patch --yes < /dev/null || true` so headless CodeBuild containers never stall on unclosed stdin or terminal spinner intervals.
- **Layer 1: Server Action Mutation Blocker (`src/lib/with-auth.ts`, `src/lib/errors.ts`)**:
  - Added `DEMO_READ_ONLY` (`HTTP 403`) error taxonomy and `DemoReadOnlyError`.
  - Enforced server-side read-only protection inside `withAuth()` for the demo tenant (`cmmh0vczm0000oiyan37vuyqf`), allowing `get*`, `list*`, `fetch*`, `search*`, and explicit `readOnly: true` operations while blocking all mutations with a clear trial CTA message.
- **Layer 2: API Route Guards (`src/lib/api-demo-guard.ts`)**:
  - Created fail-closed `assertDemoReadOnlyAllowed()` helper returning HTTP `403 DEMO_READ_ONLY` for demo tenant sessions.
  - Wired Layer 2 guards into all protected upload endpoints (`/api/protected/upload/**`), backup import endpoints (`/api/protected/backup/import*`), `/api/work-orders` (`POST`), `/api/protected/cleanup/status-reports`, `/api/protected/support`, and `/api/protected/subscription/*` routes.
- **Layer 3: Database-Level Read-Only Enforcement (`src/lib/tenant-db.ts`)**:
  - Updated `withTenant()` to execute `SELECT set_config('transaction_read_only', 'on', true)` inside PostgreSQL transactions for `cmmh0vczm0000oiyan37vuyqf` (unless `allowDemoWrite: true` is explicitly passed), providing defense-in-depth without affecting real paying workshops, 14-day trials, or `scripts/seed-demo.ts`.
- **Phase 6: Frontend Read-Only UX & Trial Conversion (`src/hooks/use-demo-readonly.ts`, `src/components/demo-upgrade-modal.tsx`, `src/components/demo-readonly-provider.tsx`)**:
  - Created `useDemoReadOnly()` hook detecting demo mode across cookies (`wrms_demo_active=true`), active session email (`demo@wrms-pro.com`), or active demo organization ID (`cmmh0vczm0000oiyan37vuyqf`).
  - Added `guardAction()` and `handleActionResult()` to gracefully intercept mutations and surface high-converting upgrade dialogs with direct 14-day free trial links.
  - Implemented `DemoUpgradeModal` using WRMS Pro alert-dialog and design tokens, clearly communicating read-only mode, trial benefits (no credit card required, unlimited records, fast 2-minute setup), and one-click trial registration.
  - Implemented `DemoReadOnlyProvider` wrapping the root application tree in `src/app/layout.tsx` with transparent HTTP 403 `DEMO_READ_ONLY` fetch interception and global event dispatching.
  - Updated `DemoBanner` in `src/components/demo-banner.tsx` with high-visibility "Start 14-Day Free Trial" action button leading directly to `/auth/sign-up`.
  - Updated `src/app/(public)/auth/sign-up/page.tsx` to allow visitors currently browsing the demo session to seamlessly navigate to the registration page without being redirected back to `/dashboard`, clearing the demo cookie upon account creation.
- **Tests**:
  - Added `src/__tests__/auth/demo-read-only.test.ts` (Layer 1) and `src/__tests__/auth/api-and-db-demo-guard.test.ts` (Layers 2 & 3).
  - Added `src/__tests__/hooks/use-demo-readonly.test.tsx` and `src/__tests__/components/demo-upgrade-modal.test.tsx` (Phase 6 frontend tests). All 308 test suites passing (4,103 tests passing).

## [v2.6.0] - 2026-11-29 (Company Settings Section, Australian Live Demo Parity & Fail-Closed Reset Safety)

### Added & Refined
- **PR #16 CI & Reconciliation Fixes**:
  - **Lint & Build CI Job**:
    - Fixed Biome check formatting in all tracked repository files (`npx biome check --write .`).
    - Cleaned unused `NEXT_PUBLIC_DEMO_URL` from `.env.example` to maintain strict parity for `npm run check:env`.
    - Wrapped uncontexted queries in `assignRoleByEmail.ts` and `getAdminStats.ts` in `withTenant(orgId, ...)` to satisfy `check:tenant-conversion`.
    - Fixed Better Auth session cookie preservation in `/api/demo/login` route by using `response.headers.append('set-cookie', ...)`.
  - **Migrations & Reconciliation CI Job**:
    - Removed non-existent `email` and `phone` arguments from `prisma.technician.create` calls in `scripts/seed-demo.ts`.
    - Aligned `prisma.invoice.create` in `scripts/seed-demo.ts` with Prisma schema (`invoiceNumber`, `subtotal`, `taxRate`, `taxAmount`, `totalAmount`, `status`, `invoiceDate`, `invoiceDueDate`, `serviceRecordId`, `customerId`).
    - Aligned `prisma.payment.create` in `scripts/seed-demo.ts` with schema requirements (`serviceRecordId`, `note`).
    - Aligned `prisma.tireWarehouse.create`, `prisma.tireLocation.create`, and `prisma.tireSet.create` in `scripts/seed-demo.ts` with schema models (`userId`, `code`, `zone`, `reference`, `checkedInAt`).
    - Reconciled all seeded `ServiceRecord` and `Quote` line items with stored financial fields under 10% GST, guaranteeing zero financial drift during `npm run reconcile:money`.

- **Phase A: Company Settings Section (Reference Spec Parity)**:
  - **Company Logo Card**:
    - Current logo preview thumbnail on the left, placeholder icon when not set.
    - Upload / Replace / Remove actions with secondary button styling.
    - Exact helper copy: `"JPG, PNG, WebP, SVG — max 2MB"`.
    - Client-side MIME and size validation (max 2MB limit).
    - Server-side validation via `checkUploadSize` and magic-byte content sniffing.
    - Strict server-side SVG security sanitization: detects and rejects `<script>`, `javascript:`, inline event handlers (`onload=`), `<foreignObject>`, `<iframe>`, `<embed>`, `<object>`, and dangerous external `<use xlink:href>` references to prevent stored XSS.
    - Server-side role authorization: strictly enforces Owner/Admin authorization (403 Forbidden for ordinary members).
    - Scoped storage under tenant-isolated `/api/protected/files/[orgId]/logos/` with safe Content-Security-Policy headers.
  - **Company Details Card**:
    - Two-column responsive grid styled with WRMS Pro cards and input design tokens.
    - Form fields sequence: Company/Shop Name, Organization Number, Label for Organization Number (with exact helper copy `"Printed next to the number on invoices and quotes. Leave empty for the default in your language, such as ABN, VAT no. or CVR."`), Phone, Email, Slogan (with helper `"One line under your name on invoices and quotes."`), and multiline Address textarea.
    - Added `workshop.slogan` and `workshop.orgNumberLabel` to `SETTING_KEYS` and `workshopSettingsSchema` with character bounds and email format checks.
    - Dirty-state handling with save shortcut button, loading states, and localized toast notifications.
  - **Document Branding Flow-Through**:
    - Extended `Header.tsx` (compact, modern, and standard header layouts) and `QuotePDF.tsx` to incorporate `slogan` directly beneath company name.
    - Rendered organization number with custom `orgNumberLabel` or defaulted per locale to `ABN` for Australian workshops.
    - Connected branding to PDF generation endpoints in `buildInvoicePdfBuffer.ts`, `/api/protected/quotes/[id]/pdf/route.ts`, and public quote share route.
  - **Internationalization Parity**:
    - Mirrored all 7 new company settings keys across all 12 supported locales (`de`, `en`, `es`, `fr`, `it`, `lt`, `nb`, `nl`, `pl`, `pt-BR`, `ru`, `tr`).
    - Verified 100% parity with 466 passing tests in `src/__tests__/i18n/translation-parity.test.ts`.

- **Phase B: Fully Populated Australian Live Demo**:
  - **Original Fictional Australian Identity**:
    - Workshop Name: "Demo WRMS Workshop", Sydney NSW.
    - ABN: Valid format fictional Australian business number `51 824 753 556`.
    - Phone: `+61 2 9555 0123` | Email: `service@wrmsproauto.example`.
    - Address: "Unit 3, 18 WRMS Way\nPyrmont NSW 2000\nAustralia".
    - Slogan: "Independent service and repair, every make".
    - Custom Demo Logo: Generated original 128x128 navy/amber logo asset stored in tenant storage and served via `/images/wrms-pro-auto-care-logo.png`.
    - Drawn Signature: Generated valid base64 cursive touch signature saved to `memberSignature` and workshop settings.
  - **Full Workshop Sections Population**:
    - **Work Orders Across All 4 Stages**: `completed` (major 60,000 km logbook service), `in_progress` (front brake pad & slotted rotor replacement), `waiting_parts` (Toyota Hilux 2" lift kit awaiting greasable shackles from courier), `pending` (OBD-II misfire scan and 30k scheduled service).
    - **Invoices Across All Statuses**: `paid` (INV-AU-1001, $638.00 paid via credit card), `sent` / unpaid (INV-AU-1002, $539.00 due), and `overdue` (INV-AU-1000, $880.00 overdue by 14 days).
    - **Quotes Across All 4 Statuses**: `draft` (QTE-AU-2001, lift kit & all-terrain tyres, $3,190.00), `sent` (QTE-AU-2002, Brembo big brake kit, $2,420.00), `approved` (QTE-AU-2003, timing belt & water pump replacement, $1,375.00), `declined` (QTE-AU-2004, cat-back stainless exhaust, $1,850.00).
    - **Australian Automotive Suppliers**: ProParts Auto Distribution, OzParts Supply Co, National Auto Wholesale.
    - **Stocked Inventory Parts**: 10 automotive parts with SKUs, barcodes, unit costs, sell prices, stock quantities, min quantities, and verified product images.
    - **Technicians with Avatars**: Dave Miller (Senior Master Tech), Chris Evans (Brakes & Underbody), Sarah Jenkins (Diagnostics & Auto Electrician).
    - **Digital Inspections**: 75-point inspection template and completed inspection report with photo attachments.
    - **Tyre Hotel Storage**: Pyrmont storage warehouse, 2 aisle/rack locations, and 2 stored seasonal tyre sets.
    - **Published Educational Blog**: 2 technical articles on Sydney driving preventative maintenance and modern synthetic engine oils.

- **Phase C: Fail-Closed Demo Reset Safety**:
  - Implemented `verifyDemoTenantOrThrow()` in `src/lib/cron/demo-reset.ts` and `scripts/seed-demo.ts`.
  - Enforced strict database verification checking both `DEMO_ORG_ID === 'cmmh0vczm0000oiyan37vuyqf'` and `portalSlug === 'wrms-pro'`.
  - Guarantees fail-closed abort if targeted against any real customer tenant, completely preserving production data.

- **Phase D: Full QA Audit & Verification**:
  - Zero reference branding sweep confirmed across entire repository.
  - TypeScript compiler: 0 errors (`npx tsc --noEmit`).
  - Biome linter & formatter: 0 errors (`npx biome check`).
  - Prisma schema validation: valid (`npx prisma validate`).
  - Vitest test battery: all test suites passing (`company-settings-api.test.ts`, `demo-seeding-and-safety.test.ts`, `translation-parity.test.ts`, and core suites).
  - Next.js production build: 253/253 routes compiled cleanly (`npm run build`).

- **Phase E: One-Click Direct Demo Entry & Total Identity Sweep**:
  - **One-Click Instant Demo Access**:
    - Direct `/api/demo/login` route establishing rate-limited (30 req/min), isolated server-side Better Auth session.
    - Deep linking support via `/demo/[...path]` catching links (e.g. `/demo/invoices`, `/demo/quotes`, `/demo/work-orders`) and forwarding to `/api/demo/login?redirect=/<subpath>`.
    - Automatically sets `wrms_demo_active=true` session indicator cookie alongside Better Auth tokens.
    - Client lands directly on `/dashboard` (or requested deep link) logged in as `WRMS Pro Demo Team — Demo WRMS Workshop` with zero registration, email, or password prompts.
  - **Slim Dismissible Demo Banner**:
    - Non-intrusive slim top notice (`py-1 px-8`) displaying: `"Demo mode — data resets periodically. Outgoing email, SMS and external integrations are disabled."`
    - Preserves dismissal state across page reloads in `sessionStorage` (`wrmspro_demo_banner_dismissed`).
    - Dual activation: triggers via server `isDemo` property or client-side `wrms_demo_active=true` cookie.
  - **Complete Prohibited Brand Sweep**:
    - Fictional suppliers: `ProParts Auto Distribution`, `OzParts Supply Co`, `National Auto Wholesale`.
    - Refactored parts integration double to generic `TradePartsCatalogProvider` (`trade-parts`).
    - 100% verified 0 occurrences of prohibited reference names across the entire repository.
  - **Reset Scheduler Infrastructure Transparency**:
    - Automated 3-hour demo reset cron logic implemented with distributed leasing (`withJobLease`) in `src/lib/cron/demo-reset.ts` and `src/cronTasks.ts`.
    - Scheduled trigger endpoint `/api/v1/cron/demo-reset` verified. Documented AWS Amplify serverless requirements (AWS EventBridge cron rule pinging `/api/v1/cron/demo-reset` with auth secret) in QA report and PR.

## [v2.5.0] - 2026-11-28 (Enterprise SEO, Australian Ranking Optimizations & Role Invite Flow)

### Added & Refined
- **Phase 1: Admin Role Management & Invite Flow**:
  - Enhanced `assignRoleByEmail` server action with full email invite capability: automatically provisions user accounts if not yet registered.
  - Added dedicated support for `Blogger` role in invite flow: ensures `Blogger` custom role with scoped blog-only permissions (`blog.read`, `blog.create`, `blog.update`, `blog.delete`, `blog.approve`) is assigned, maintaining complete workshop isolation.
  - Refined role selector in `admin-users.tsx` with dedicated Super Admin, Workshop Admin, and Blogger options accompanied by descriptive security boundaries.
  - Verified with 6 unit tests in `src/__tests__/features/admin/assign-role-by-email.test.ts`.

- **Phase 2: Enterprise SEO Foundation (Australian Automotive Focus)**:
  - Homepage & Global Metadata: updated `<title>` to `"WRMS Pro | #1 Workshop Management Software in Australia"` and enriched descriptions with Australian GST, ACL compliance, digital inspections, and workshop management keywords.
  - Structured Data (JSON-LD):
    - Added `localBusinessSchema()` with `AutomotiveBusiness` schema for WRMS Pro (Sydney NSW 2000, Australia, AUD currency).
    - Enhanced `softwareSchema()` with AUD pricing ($49/month), operating systems, and Australian workshop features.
    - Enhanced `articleSchema()` with direct author and cover image absolute URLs.
    - Injected `localBusinessSchema()` into homepage head alongside Organization, WebSite, and SoftwareApplication schemas.
    - Added Australian GST and Australian Consumer Law (ACL) statutory warranty questions and answers to homepage FAQ schema.

- **Phase 3: Sitemap, Robots.txt & Media Optimization**:
  - Strict `robots.ts` crawler directives: blocks private and dynamic routes (`/dashboard/`, `/settings/`, `/portal/`, `/admin/`, `/api/`, `/share/`, `/auth/`), permits public content (`/`, `/blog/`, `/use-cases/`, `/pricing`), and points directly to sitemap index.
  - Media & Next/Image: Configured `images.unsplash.com` in `next.config.ts` remote patterns. Updated public blog index and article pages to Next.js `<Image />` with responsive dimensions and lazy loading.

- **Phase 4: SXO & Content Internal Linking**:
  - Added contextual internal links in blog articles pointing to core workshop feature use-cases: Auto Repair Workshops, Digital Vehicle Inspections, GST Invoicing & Billing, and Plans & Pricing.

- **Phase 5: Full QA Verification**:
  - TypeScript: 0 errors (`npm run typecheck`).
  - Biome: 0 errors (`npm run check` across 1,558 files).
  - Prisma: Schema valid (`npx prisma validate`).
  - Vitest: 301 test files passed, 4,055 tests passing, 0 failures (`npx vitest run`).

## [v2.4.0] - 2026-11-28 (Demo Flow, Role Refinement, UI Polish & Final QA)

### Added & Refined
- **Phase 1: Sign-In Flow Overhaul & "See Live Demo"**:
  - Removed split login ("Clean state vs Demo" toggle) from `/auth/sign-in`. Default sign-in routes directly to clean tenant.
  - Replaced "See pricing" on marketing landing page with prominent "See Live Demo" CTA.
  - Added "See Live Demo" button to top navigation bar and mobile sheet menu for unauthenticated visitors.
  - Implemented `/api/demo/login` and `/demo` bypass endpoints that automatically provision credentials, sign in, and redirect with session cookies to `/dashboard`.
  - Verified with 3 tests in `src/__tests__/auth/demo-bypass.test.ts`.

- **Phase 2: Australian Demo Account Data Seeding**:
  - Built comprehensive seed script `scripts/seed-demo.ts` accessible via `npm run seed:demo`.
  - Populated Demo WRMS Workshop demo tenant with 8 Australian vehicles (Holden Commodore VF II SS-V Redline, Ford Ranger Wildtrak, Toyota Hilux SR5, Mazda CX-5 Akera, Hyundai i30 N Premium, Subaru Outback, etc.) with verified vehicle images.
  - Seeded 6 realistic Australian customers with NSW/VIC/QLD addresses and phone numbers.
  - Seeded 4 active and completed work orders with parts and labor items.
  - Seeded 75-point digital vehicle inspection report with photo attachments.
  - Seeded calendar appointments, active service reminders, SMS customer messaging threads, and tyre hotel storage sets.
  - Configured Australian workshop settings (Mon-Fri 07:00-17:00 opening hours, 10% GST, Australia/Sydney timezone, metric units).
  - Multi-tenant isolation verified with `organizationId` scoping.

- **Phase 3: Admin Roles & Organization Overview**:
  - Added `assignRoleByEmail` server action and interactive "Assign Role by Email" dialog in Admin Panel (`admin-users.tsx`).
  - Allowed Owner/Super Admin to promote users to Super Admin or assign Admin role via email address.
  - Refined role matrix: Super Admin (full platform access), Admin (access to workshop overview, users, work orders, customers, blog; restricted from platform-level billing/settings), Blogger (strictly isolated to Blog module with 403 on non-blog API routes).
  - Enabled Organization Overview dashboard (`/admin`) for both Super Admins and Workshop Admins, with workshop-level metrics for Admins and platform-level metrics for Super Admins.
  - Verified with 4 tests in `src/__tests__/features/admin/assign-role-by-email.test.ts`.

- **Phase 4: Customer Portal Polish & Blog Removal**:
  - 100% verified zero blog routes, links, or RSS references in Customer Portal (`src/app/(public)/portal/`).
  - Verified vehicle history, upcoming appointments, invoices, stored tyres, and responsive empty states.

- **Phase 5: Settings UI Refinements & Password Toggles**:
  - Moved "Appearance" settings into its own distinct top-level category outside Localization/General in `SETTINGS_CATEGORIES` and `SETTINGS_PAGES`.
  - Added "Appearance" category translation across all 12 supported locales.
  - Created and applied global `PasswordInput` component with accessible eye icon toggle across all password fields: Login, Sign Up, Reset Password, Account Settings Profile change password, 2FA enable/disable modals.
  - Added shared demo environment notice to Account Settings: "This is a shared demo environment. Other visitors' sessions are hidden for privacy."
  - Verified with unit tests in `src/__tests__/components/password-input.test.tsx` and `src/__tests__/features/appearance-category.test.ts`.

- **Phase 6: Strict Rebranding Audit ("Zero Reference Branding Sweep")**:
  - Repo-wide audit confirmed 0 occurrences of prohibited reference branding.
  - Verified support error quote format strictly conforms to `WR-XXXXXX`.

- **Phase 7: Full QA Audit & Verification**:
  - TypeScript compiler: 0 errors (`npm run typecheck`).
  - Biome linter & formatter: 0 errors (`npm run check`).
  - Prisma schema: Valid (`npx prisma validate`).
  - Vitest test suite verified passing.

## [v2.3.0] - 2026-11-28 (Final Audit, Refinement & QA Pass)

### Added & Refined
- **Phase 1: Advanced Customizable Keyboard Shortcuts ("Your Own Keys")**:
  - Built interactive settings interface in `ShortcutsSettings.tsx` at `/settings/shortcuts`.
  - Global master toggle: "Use keyboard shortcuts" to enable or disable all shortcuts system-wide.
  - Single-letter calendar switch: Controls bare keys (`W`, `M`, `D`, `T`) with explicit voice control conflict guidance.
  - Alt+G modifier sequence system: Two-step sequence engine allowing rapid navigation (e.g. `Alt+G then Alt+W` for Work Orders) without accidental typing triggers.
  - Interactive key recorder: Real-time key combination capture with pulse indicator, `Esc` cancellation, reserved browser key blocking, and conflict clash detection ("Use here" vs "Pick another").
  - Per-shortcut toggle switches and individual "Reset" / "Reset all to default" buttons.
  - Zero-latency localStorage persistence (`wrmspro-keyboard-shortcuts`) with cross-tab sync.
  - Verified with 9 comprehensive tests in `src/__tests__/features/shortcuts-customizable.test.ts`.

- **Phase 2: Feature Removal (OBD-II Fault Codes Removal & Customer Portal Audit)**:
  - Removed OBD-II Fault Codes (DTC) module, routes (`/fault-codes`), and sidebar menu entry per product requirements.
  - Verified Customer Portal (`src/app/(public)/portal/`) has zero blog or non-portal customer routes.
  - Ensured database models remain clean with zero schema destruction.

- **Phase 3: Blog Automation & Content Seeding**:
  - Added "Blog Automation & AI Drafts" management card in `/blog-admin` with LLM API Key vault (`wrmspro-llm-api-key`).
  - Added "Generate Draft" button in `BlogEditor.tsx` with automotive repair outline generation.
  - Seeded 3 comprehensive Australian automotive articles in `content/blog/`:
    1. *How to Reduce Workshop Turnaround Time with Digital Work Orders*
    2. *Understanding Australian Consumer Law (ACL) for Independent Mechanics*
    3. *The Complete Guide to Digital Vehicle Inspections (DVI) & Customer Trust*
  - Verified with 14 passing tests in `src/__tests__/features/blog-module.test.ts`.

- **Phase 4: Strict Rebranding Audit (Zero Reference Branding Sweep)**:
  - Rebranded all search index keywords and anchor IDs (`about.ts`, `install.ts`, `subscription.ts`, `team.ts`, `webhooks.ts`).
  - Renamed parity matrices and documentation files to remove legacy vendor naming.
  - Repository-wide grep test confirms strictly 0 occurrences of legacy reference branding.
  - Verified error quote references strictly format as `WR-XXXXXX` across all API and UI layers.

- **Phase 5: In-App Documentation Updates**:
  - Rewrote `content/docs/administration/shortcuts.mdx` with complete documentation of the customizable shortcuts engine.
  - Created `content/docs/administration/blog.mdx` documenting the Blog Module, Blogger role isolation, and AI draft generation.
  - Cleaned all fault code references from `content/docs/workshop/meta.json`.

## [v2.2.0] - 2026-11-28 (Release Branch: `release/wrmspro-parity-audit`)

### Fixed (Final QA & Hardening Pass)
- **API Error Leak Guard (`work-orders/route.ts`)**: Replaced raw `err.message` interpolation in the work-orders catch block with `apiError(err, { fallback: 'Internal Server Error' })`. All 14 no-error-message-leak tests confirmed passing (`src/__tests__/api/no-error-message-leaks.test.ts`).
- **Blog Module — Blogger Role 403 Isolation (API Layer)**: `GET /api/work-orders` and `POST /api/work-orders` now explicitly return HTTP 403 (`Forbidden: Blogger role is strictly isolated from work orders`) when called by any staff member whose custom role satisfies `isBloggerRole()`. Role boundary is enforced at: (1) UI layout redirect in `src/app/(authenticated)/layout.tsx`, (2) sidebar subject filter in `src/components/app-sidebar.tsx`, and (3) server API guard in `src/app/api/work-orders/route.ts`.
- **Biome Format Fixes**: Resolved multi-line ternary formatting divergences in `workshop-calendar.test.ts` after `npx biome check --write`. 1,548 files verified clean.
- **Severity Enum Expansion (`attachFaultCodeSchema`)**: Expanded allowed fault-code severity values to include `low`, `medium`, `high`, and `critical` in addition to the existing `minor`, `needs_work`, `immediate_attention`, `urgent`. Added `mapSeverity()` bridge helper in `faultCodeActions.ts`.
- **TypeScript Compile**: 0 errors (`npx tsc --noEmit`). All new Blog, Blogger isolation, and API guard modules pass strict type checking.
- **Prisma Schema**: Schema valid (`npx prisma validate`). Blog module models (`BlogPost`, `BlogCategory`, `BlogTag`, `BlogTagOnPost`, `BlogMedia`) correctly defined with tenant-scoped `organizationId` FKs and RLS-compatible structure.

## [v2.1.0] - 2026-11-28 (Release Branch: `release/wrmspro-parity-audit`)

### Added & Fixed (Feature Parity Sweep, Blocker Fixes & Blog Module)
- **Phase 1: Dashboard Blocker Crash Resolved (`WR-S3PEFC`)**:
  - Eliminated full-page unhandled crash caused by database query failures and unmigrated columns.
  - Implemented independent widget-level error boundaries in `dashboard-client.tsx` and server fallback stats in `page.tsx`.
  - Added inline retryable toast notification banner preventing user lockout.
  - Verified with 4 unit & integration tests in `dashboard-resilience.test.ts`.
- **Phase 2: Appearance Settings (Themes & Typography)**:
  - 8 distinct WCAG-compliant color themes (`light`, `dark`, `graphite`, `ocean`, `forest`, `midnight`, `carbon`, `amber`) plus `system` in `src/lib/themes.ts`.
  - 4 specialized font sets (`default`, `workshop`, `precise`, `legible`) with live job card preview in `FontSetPicker.tsx`.
  - Clean-room localStorage persistence (`wrmspro-theme`, `wrmspro-font`) and zero-FOUC pre-paint script in `layout.tsx`.
  - Verified with 8 tests in `appearance-settings.test.ts`.
- **Phase 3: Workshop Operating Hours, AU Holidays & Calendar Feeds**:
  - Enforced Mon–Fri 07:00–17:00 default workshop hours with "Copy Monday" action.
  - Master switch for closures, leave, and public holidays in `calendar.ts`.
  - Statutory Australian public holidays for all 8 states and territories (NSW, VIC, QLD, WA, SA, TAS, ACT, NT) via Nager.Date.
  - RFC 5545 `.ics` external holiday calendar feed subscription management (`HolidayFeedsCard.tsx`).
  - Verified with 7 tests in `workshop-calendar.test.ts`.
- **Phase 4: OBD-II Diagnostic Trouble Code (DTC) Directory Parity**:
  - Full SAE J2012 / ISO open-standard fault code dataset across Powertrain (P0/P2), Chassis (C0), Body (B0), and Network (U0) in `dtcDictionary.ts`.
  - Strict deduplication guarantee ("A fault code that was found no longer has two").
  - Attach fault codes directly to active vehicles and work orders (`attachFaultCode`, `AttachFindingDialog`).
  - Verified with 6 tests in `fault-codes.test.ts`.
- **Phase 5: Tire Hotel Parity**:
  - End-to-end customer storage set tracking: rack/shelf coordinate allocation, capacity arithmetic with occupancy bands (`empty`, `comfortable`, `tight`, `full`, `over`).
  - Work order add-on integration, service reminders, and customer portal stored tires tab with tread depths in mm and seasonal badges.
  - Verified with 4 tests in `tire-hotel-parity.test.ts`.
- **Phase 6: Settings Sidebar Live Search & Deep-Linking**:
  - Instant client-side search input at the top of the settings sidebar.
  - Scored fuzzy and token matching engine (`matcher.ts`) with character highlight `<mark>`.
  - Deep linking directly to individual cards, switches, and fields.
  - Spotlight animation ring (`wrmspro:settings-spotlight`) highlighting matched settings.
  - Keyboard navigation (ArrowDown, ArrowUp, Enter, Escape).
  - Verified with 6 tests in `settings-search.test.ts`.
- **Phase 7: Proprietary Blog Module, Blogger Role & Public Marketing Feeds**:
  - Multi-tenant database models: `BlogPost`, `BlogCategory`, `BlogTag`, `BlogTagOnPost`, `BlogMedia`.
  - Clean-room server-side HTML sanitizer (`sanitizeHtml.ts`) stripping scripts, malicious event handlers, and unsafe protocols for zero XSS risk.
  - TipTap rich-text editor with markdown shortcuts, headings, lists, tables, code, blockquotes, and live preview (`BlogEditor.tsx`).
  - Dedicated "Blogger" staff role with granular permissions (`blog.view`, `blog.write`, `blog.publish`).
  - Strict Blogger role route isolation: blocked from non-blog operational routes (`/dashboard`, `/work-orders`, `/invoices`, `/settings`), redirected to `/blog`.
  - Automated auto-publish queue (`/api/cron/publish-blog`).
  - Public marketing blog at `/blog` and `/blog/[slug]` with dynamic RSS feed at `/blog/rss.xml` and seeded Australian workshop articles.
  - Full audit log coverage (`blog_create`, `blog_update`, `blog_publish`, `blog_delete`).
  - Verified with 13 tests in `blog-module.test.ts`.
- **Phase 8: Parity Gap Sweep & Keyboard Shortcuts Parity**:
  - Global cheat sheet dialog (`ShortcutsHelpDialog.tsx`) triggered by `?` keypress.
  - Full keyboard shortcuts registry covering global, navigation, and workshop actions.
  - Complete parity gap sweep documented in Gap Register.

## [v2.0.0-rc1] - 2026-11-24 (Release Branch: `release/wrmspro-parity-audit`)

### Added (Final Verification, Hardening & Playwright E2E Battery)
- **Full Authenticated Playwright E2E Battery (92 Tests)**: Real HMAC-SHA256 cookie signing (`better-auth.session_token`), zero "redirect to sign-in" pass conditions, complete 9-step money lifecycle spec (`full-money-lifecycle.spec.ts`), real browser screenshot capture (`docs/screenshots/auth-sign-in.png`, `docs/screenshots/auth-dashboard.png`), and 100% green pass rate across Chromium and Mobile Chrome.
- **Full-Schema PostgreSQL RLS Hardening (88/88 Tables Isolated)**: Full audit and enforcement across 101 database tables in `docs/rls-table-ledger.md`. Applied FORCE ROW LEVEL SECURITY across all 88 tenant tables (58 direct, 4 dual-arm/credential, 26 cascade child with parent `EXISTS` queries) with fail-closed uncontexted access and 42501 cross-tenant mutation rejection under unprivileged runtime role `wrms_app` (`NOBYPASSRLS`).
- **Real Database Concurrency Verification (`scripts/test-real-db-concurrency.ts`)**: Concurrent sequential customer numbering (10 parallel requests in Org Alpha and Org Beta, zero collisions, strictly monotonic sequences), row-locked monotonic odometer contention (`SELECT ... FOR UPDATE`), and customer handoff session token resolution under RLS.
- **Safe Cutover Runbook v2 (`docs/operations/cutover-runbook-v2.md`)**: Documented and live-rehearsed cutover runbook eliminating the RLS outage window by strictly ordering: (1) additive DDL migrations as `wrms_migrator`, (2) Next.js application deployment, and (3) FORCE RLS role activation as `wrms_app`.
- **Architectural Amendments & Decisions (A1–A8 & ADR-039)**: Preserved work order transition graph with stage inheritance, non-billable cancelled state, monotonic meter jump warnings (>5,000 km, >500 h), 3-day paid grace / 0-day trial expiry, semantic badge tokens, MYOB proposal, and commercial SaaS focus.
- **Stable Blocker Register (`APPROVALS_REQUIRED.md`)**: Restructured immutable blocker register BLK-01 to BLK-25 with owner decision rows OD-01 to OD-10 and full A1–A8 crosswalk.

### Added (Module Parity Wave 4: External Integrations & Connectors)
- **Xero Accounting Adapter (`xeroAdapter.ts`)**: Bi-directional integration with Xero Australia (OAuth 2.0 PKCE, contact sync, invoice creation with 10% AUD GST, integer cents precision, and payment reconciliation).
- **PayPal Checkout Adapter (`paypalAdapter.ts`)**: PayPal REST API v2 integration for online credit/debit card and PayPal wallet payments in AUD with instant order capture.
- **Zoho Books Adapter (`zohoBooksAdapter.ts`)**: Australian edition integration for automated contact and invoice synchronization.
- **Whisper Speech-to-Text Adapter (`whisperAdapter.ts`)**: Audio dictation transcription engine for technician inspection findings and voice notes.
- **Custom OpenAI-Compatible Adapter (`openaiCompatibleAdapter.ts`)**: Connection engine for self-hosted and custom AI endpoints with custom base URLs and models.
- **Direct Meta WhatsApp Cloud API (`whatsappMetaAdapter.ts`)**: Direct v21.0 Cloud API messaging without aggregator markups.
- **S3 Destination Adapter (`s3DestinationAdapter.ts`)**: Credential probe and connectivity check for customer-owned AWS S3 / Cloudflare R2 backup storage.
- **Integration Detail UI (`/settings/integrations/[id]`)**: Full interactive detail page with live connection testing, credential configuration, and secure disconnect controls.
- **Integration Test Battery**: Comprehensive Vitest test suites verifying Xero OAuth/GST, PayPal orders, Zoho sync, OpenAI compatibility, and S3 connectivity (59 passing integration tests).

### Added (Module Parity Wave 3: Platform, Documents & Floor Operations)
- **Spreadsheet Data Import (`ImportBatch`, `ImportRowError`)**: Multi-entity CSV import wizard with delimiter detection, Australian auto-mapping (`Rego`, `Odometer`, `Retail AUD`), validation, dry-run mode, and safe batch undo rollback for customers, vehicles, and inventory.
- **Inspection Reminders (`InspectionReminderCampaign`, `InspectionReminderSend`)**: Periodic reminder campaign engine calculating due dates, advance reminder windows, template token rendering, and 30-day send deduplication.
- **Document Designer (`DocumentDesign`, `DocumentDesignSnapshot`)**: 12 modular layout sections with customizable visibility and ordering, plus immutable snapshotting attached to finalized invoices and quotes.
- **Realtime Activity Bus (`RealtimeActivity`)**: Multi-tier realtime transport with local in-memory emitter for connected WebSockets and PostgreSQL-persisted activity bus with client polling fallback (ADR-041).
- **Data Settings & Encrypted Remote S3 Backups (`BackupDestination`, `BackupRun`)**: Offsite automated backup destinations with AES-256-GCM client-side encryption, SHA-256 integrity checksums, and dry-run restoration rehearsal (ADR-040).
- **Public Share Link Controls**: Configurable link expiry (7 to 90 days), terms & conditions acceptance gate, and PDF download permissions.
- **Keyboard Shortcuts Engine**: Global cheat sheet (`?`), quick search (`/`), and rapid 2-key navigation and action shortcuts.
- **Mobile Camera Handoff Route (`/(public)/p/[token]`)**: Secure mobile photo capture upload for work orders and safety inspections.
- **Technician Floor PINs & Touch Signatures (`MemberSignature`, `TechnicianLoginCode`)**: 4-to-6 digit floor PIN hashing with salt, kiosk tablet pairing token, and touch signatures.
- **Background Cron Jobs**: 4 automated jobs registered and runnable via EventBridge HTTP endpoint (`appointment-notifications`, `backup-runs`, `sweep-orphan-files`, `heartbeat`).

### Added (Module Parity Waves 1 & 2)
- **Work Order Statuses & Stages (`WorkOrderStatus`)**: Custom tenant-defined workflow statuses categorized into 6 lifecycle stages (`lead`, `booked`, `in_progress`, `review`, `completed`, `cancelled`) with automated SMS/WhatsApp notifications and audit logging.
- **Workshop Calendar & Public Holidays (`WorkshopClosure`, `TechnicianAbsence`)**: Weekly operating hours with copy-Monday shortcut, Nager.Date Australian public holiday sync (national + state/territory), custom full/partial workshop closures, technician leave, and timezone-aware DST calculations (`Australia/Sydney`).
- **Warranty Tracking & ACL Statutory Compliance**: Mandatory Australian Consumer Law (ACL) statutory text non-excludability guarantee notices on quotes, service records, and tax invoices. Document snapshots preserve terms on acceptance and invoice finalization.
- **Interactive Vehicle Condition Map (`ConditionMark`, `ConditionMarkType`)**: Vector damage diagram (sedan, hatch, estate, SUV, van, pickup/ute, motorcycle), precision panel tap-to-pin, severity grading (minor/major), note/photo attachments, and carry-over from earlier visits.
- **Diagnostic Trouble Codes (SAE J2012 / ISO DTC)**: Bundled open-standard OBD-II diagnostic fault code dictionary with instant search, code definitions, and work order/finding attachment (zero proprietary vendor dependencies).
- **Meters & Monotonic Odometer Engine**: Odometer reading entry with jump warnings (>100,000 km threshold), row-level concurrency lock on `Vehicle`, and rollback to highest remaining reading on service record deletion.
- **Equipment & Machinery Register (`Equipment`)**: Workshop asset inventory tracking make, model, serial number, calibration intervals, and overdue calibration warning banners.
- **Sequential Customer Reference Numbers**: Unique consecutive customer numbering per organization (`1001`, `1002`, etc.) with zero-collision concurrent assignment.
- **Playwright Parity E2E Specs**: 8 end-to-end specifications created in `e2e/parity/` covering all Wave 1 & 2 modules.
- **Fumadocs User Documentation**: Added comprehensive documentation pages for all Wave 1 & 2 modules in `content/docs/`.

### Changed & Hardened
- **Marine Terminology Purge (Exclusion #7)**: Complete removal of all boat/marine/vessel terminology and diagrams across `src/`, `public/`, `messages/` (all 12 locales), and `content/docs/`, establishing a clean automotive workshop focus.
- **Status Lifecycle Architecture (ADR-038)**: Formalized 6-stage lifecycle preserving quote leads, QA review, and zero data destruction on cancellation.
- **Multi-Tenant RLS & Security**: Row-level security (`ENABLE` and `FORCE ROW LEVEL SECURITY`) with `withTenant` wrapper and `wrms_app` runtime grants across all additive models.
