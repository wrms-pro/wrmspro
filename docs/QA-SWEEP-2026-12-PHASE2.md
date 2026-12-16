# WRMS Pro — Phase 2 Clean Onboarding, AWS FinOps & TorqVoice Parity QA Log (December 2026)

- **Branch / Commit Target:** `feat/clean-onboarding-and-torqvoice-parity` -> `main` (from `aa36fbf`)
- **Production RDS Applied:** `wrms-pro-db-sydney-v2` (`ap-southeast-2`, PostgreSQL 16) — migration `20261216120000_share_link_expiry` applied cleanly (`Database schema is up to date!`)
- **Reversible Rollback SQL:** `prisma/manual/rollback-20261216120000.sql`

## 1. Automated Gate & Test Verification Results

| Gate / Check | Command | Outcome | Observed Scope |
|---|---|---|---|
| Env Parity | `npm run check:env` | PASS (`0`) | Environment variables matched |
| TypeScript | `npm run typecheck` | PASS (`0`) | Full project `tsc --noEmit` |
| Biome Lint & Format | `npm run check` | PASS (`0`) | `1,650` files checked |
| Tenant Scoping | `npm run check:tenancy` | PASS (`0`) | `67` tenant-owned models, `0` violations |
| Tenant Escape | `npm run check:tenant-escape` | PASS (`0`) | `850` `withTenant` blocks across `273` files, `0` escapes |
| Network in Transaction | `npm run check:network-in-tx` | PASS (`0`) | `850` `withTenant` blocks across `273` files, `0` violations |
| Query Bounds | `npm run check:queries` | PASS (`0`) | `185` `findMany` calls across `70` growth models, `0` violations |
| Dependency Security | `npm run check:deps` | PASS (`0`) | `14` reviewed advisories, `0` unreviewed, `6` Dockerfile pins |
| Migration Structure | `npm run check:drift` | PASS (`0`) | `69` migrations on disk |
| RLS Policy Ledger | `npm run rls:policies -- --check` | PASS (`0`) | All `88` tenant tables covered |
| Unit & Integration Suite | `npx vitest run --maxWorkers=4` | PASS (`0`) | **334/334 files passed**, **4,265 passed**, **8 skipped** (pre-existing `rls-auth-e2e.test.ts` Postgres superuser fixture tests) |
| Production Build | `npm run build` | PASS (`0`) | Next.js 16.3.6 (Turbopack), **256** routes compiled cleanly |

> **Latency Note:** Under default 11+ worker parallel CPU contention in `npm test`, `demo-seeding-and-safety.test.ts` and `keyboard-marks.test.tsx` (both dynamically transforming heavy modules under `vitest.config.ts` `testTimeout: 20_000`) hit transform latency once before passing cleanly under bounded `--maxWorkers=4` (all 334 files / 4,265 active tests passing with zero assertion relaxations).

## 2. Clean-State & Feature Parity Verification Matrix

| Area | Verification Method | Result | Notes |
|---|---|---|---|
| **Phase 1: Clean-State Onboarding & Demo Isolation** | `clean-state-onboarding.test.ts` (`4/4`) + source audit + `/auth/sign-up` check | PASS | `provisionOnboarding.ts` (`enforceCleanState=true`), `finalizeOnboarding.ts` (`enforceCleanState=true`), `OnboardingWizard.tsx` (`SHOW_SAMPLE_DATA_STEP=false`), `ensureDemoUser()` gated behind `isDemoMode`, `startDemoResetCron()` skipped when disabled, `npm run seed:dev` available for local development; onboarding prompt `"Add your first customer"` |
| **Phase 2: AWS Cost Audit (`docs/operations/aws-costs.md`)** | Live AWS Cost Explorer + RDS + ECS + EventBridge CLI queries | PASS | Root-caused Nov RDS `$24.26` (`db.t3.micro` post-free-tier compute `$20.16` + `20 GiB gp2` `$2.76` + excess backup snapshots `$1.34`), separated unrelated Dec `corewave-staging-cluster` ECS/ELB costs, documented optimization plan |
| **Phase 3A: Team Enrollment (`getMemberSeats`, `resendInvitation`)** | `team-enrollment.test.ts` (`4/4`) + `manage-settings-needs-a-guard.test.ts` (`10/10`) | PASS | Added seat quota usage badge, pending invitation token rotation + 7-day expiry extension + SES/fallback URL resend |
| **Phase 3B (1): Customer Portal Themes & Feature Toggles** | `portal-settings-and-themes.test.ts` (`7/7`) | PASS | Added 5 themes (`daylight`, `garage`, `print`, `editorial`, `colour`), custom hex accent with WCAG contrast ink (`onAccentFor`), opening hours visibility (`PORTAL_HOURS_VISIBLE`), email alerts (`SERVICE_REQUEST_ALERTS_EMAIL`), messaging (`PORTAL_MESSAGES`), and stored tyre visibility (`PORTAL_SHOW_TIRES`) |
| **Phase 3B (2): Share Link Expiry Rules & Management** | `share-expiry.test.ts` (`6/6`) + `voided-invoice-cannot-be-paid.test.ts` (`4/4`) | PASS | Per-kind rules (`never`, `afterSharing`, `afterPayment`), `Australia/Sydney` wall-clock deadlines, searchable active/expired manager, per-doc expiry overrides, bulk revocation (`FRESH_SHARE_LINK`), and HTTP `410` / `ShareLinkExpiredCard` enforcement on invoice/quote/inspection/PDF/checkout/verify endpoints |
| **Phase 3C: Work Order Title Template** | `work-order-title.test.ts` (`4/4`) | PASS | Token substitution (`{order_number}`, `{license_plate}`, `{customer_name}`, `{vehicle}`, `{service_type}`) in `createDraftRecord.ts`, `createDraftServiceRecord.ts`, and live AU preview in `/settings/workshop` |
| **Phase 3D & 3E: Tyre Hotel & Data Management Parity** | Source inspection & build check | PASS | Verified existing WRMS Pro seasonal storage billing, wash/mount/balance prep, replacement thresholds (anchored `#tire-hotel-billing`, `#tire-hotel-prep`), plus LubeLog ZIP, Invoice Ninja JSON, 15 export categories, and Danger Zone actions |
| **Phase 3F: Blog Automation Fix** | `daily-blog-automation.test.ts` (`13/13`) | PASS | Exported `publishBlogCron` in `src/cronTasks.ts`, invoked in `src/instrumentation.ts`, promoted due `scheduled` posts in `src/lib/blog.ts`, added zero-cost `.github/workflows/blog-cron.yml` |
| **Phase 4: End-to-End Authenticated Owner Walkthrough** | Live Chrome / Playwright | **BLOCKED (external creds)** | Owner session password / MFA for live `wrmspro.com.au` and sign-up Turnstile CAPTCHA human challenge cannot be bypassed per security rules; public marketing, `/auth/sign-up`, and `/blog` rendering verified live |

## 3. Defect Register (Phase 2)

| ID | Severity | Component | Description | Resolution |
|---|---|---|---|---|
| `P2-001` | **P0** | `src/cronTasks.ts`, `src/instrumentation.ts`, `src/lib/blog.ts` | `publishBlogCron()` was unregistered and `getPosts()` ignored due `scheduled` posts | Registered `publishBlogCron()`, promoted due posts cleanly, added `.github/workflows/blog-cron.yml` (`daily-blog-automation.test.ts` 13/13) |
| `P2-002` | **P1** | `src/features/vehicles/Lib/createDraftRecord.ts` | Biome flagged `dateStr`/`titleTemplate` placed after returning `for (let attempt = 0;;)` loop | Moved declarations before retry loop (`biome check .` + `work-order-title.test.ts` 4/4) |
| `P2-003` | **P1** | `share-links-client.tsx` -> `listShareLinks.server.ts` | Client component imported `shareLinkKey` from `.server.ts`, dragging Node/Prisma `pg` into client bundle | Extracted shared types + `shareLinkKey` to `shareLinkSchema.ts` (`npm run build` 256 routes green) |
| `P2-004` | **P1** | `listShareLinks.server.ts` | Unbounded `findMany` on growth tables (`serviceRecord`, `statusReport`) flagged by `check:queries` | Added `MAX_COLLECT_PER_KIND = 500` + `orderBy: { createdAt: 'desc' }` (`check:queries` 0 violations) |
| `P2-005` | **P1** | `checkout/route.ts` | Standalone `findSharedDocument` call broke existing `voided-invoice-cannot-be-paid.test.ts` minimal DB mock | Computed link expiry directly from fetched `invoice.serviceRecord` + `settingsMap` after void guard (`4/4` pass, 1 fewer DB query) |
