# WRMS Pro — Full Audit (2026-09-24)

Companion documents: `WRMS_PRO_TEST_MATRIX.md` (tester issues),
`WRMS_PRO_PERFORMANCE_REPORT.md`, `WRMS_PRO_SECURITY_AUDIT.md`,
`WRMS_PRO_SEO_AUDIT.md`, `WRMS_PRO_UI_UX_AUDIT.md`,
`WRMS_PRO_RELEASE_REPORT.md`, `WRMS_PRO_CHANGELOG.md`, `/DESIGN.md`.

## Stack (discovered, not assumed)

| Layer | Actual |
|---|---|
| Framework | Next.js 16.3 (App Router, Turbopack, `proxy.ts` instead of middleware), React 19.2 |
| Database | PostgreSQL via Prisma 7 + `@prisma/adapter-pg`; 59 migrations; RLS policies exist, app role currently bypasses them (documented by the project) |
| Auth | better-auth 1.6.25: email+password (verification required), Google OAuth, two-factor plugin; Cloudflare Turnstile on sign-in/up |
| Email | Provider chosen from DB settings: SMTP / Resend / Postmark / Mailgun / SendGrid / **SES (production)** |
| Storage | Local disk or S3 (production: S3 us-east-1); files served through `/api/protected/files` |
| Billing | Stripe subscriptions (4 plans) |
| Hosting | AWS Amplify WEB_COMPUTE (eu-north-1) behind CloudFront; RDS db.t3.micro (us-east-1) |
| Analytics | GA4 / Google Ads tags, PostHog (cloud) |
| **Not used** | Supabase (brief assumed it; the repo does not use it) |

## Route inventory

- **Public:** `/`, `/pricing`, `/contact`, `/blog`, `/blog/[slug]`, `/blog/rss.xml`, `/privacy`, `/terms`, `/auth/{sign-in,sign-up,verify-email,verify-2fa,forgot-password,reset-password}`, `/onboarding`, `/onboarding/finalize`, `/share/{invoice,quote,inspection,status-report,terms}/…`.
- **App (authenticated, 60+ pages):** dashboard, work-board (+ presenter), work-orders, calendar, customers(+[id]), vehicles(+[id], service new/[id]), inspections(+[id]), quotes(+[id]), sales/[serviceId], billing(+recurring), inventory(+[id], suppliers, purchase-orders(+[id])), reports, reminders, messages, observations, labor-presets, tire-hotel(+[id], forecast, storage), audit-log, telegram, whatsapp, admin(organizations, users, settings), settings (34 pages).
- **API:** auth catch-all; protected (uploads ×7, files, PDFs, backup import/export, subscription ×5, support, ws, fetch-metadata); public (share PDFs/checkout, portal auth, confirm-email-change, logos, CSP report, track-view); webhooks (Stripe ×2, PayPal, Vipps, Twilio/Telnyx/Vonage SMS, Telegram, WhatsApp); cron (`/api/v1/cron/[job]`, 11 jobs); health.

## Baseline (before any change)

| Check | Result |
|---|---|
| `tsc --noEmit` | pass |
| `biome lint .` | 46 errors (mostly stray root scripts + a non-UTF-8 file; some in src) |
| `vitest run` | 210/211 files, 3172/3176 tests — **4 failing** (sign-in tests broken by the previous commit) |
| `check:tenancy` | **failing** (stale exceptions masking a finding) |
| `check:deps` | failing (4 unreviewed high/critical advisories; Dockerfile pin drift) |
| `npm run seed:demo` | broken (`server-only` under tsx) |

## Final state

| Check | Result |
|---|---|
| `tsc --noEmit` | **pass** |
| `next build` (Next 16.3.6) | **pass** |
| `vitest run` | **222/222 files, 3277/3277 tests pass** |
| `check:tenancy`, `check:tenant-escape`, `check:queries`, `check:network-in-tx`, `check:deps`, `check:tenant-conversion`, `check:env` | **all pass** (the last two were failing at HEAD; fixed) |
| Lint on changed files | **all 133 clean** |

## Additional bugs found beyond the tester report

| ID | Bug | Status |
|---|---|---|
| A1 | Secrets committed via build script (S1) | Code fixed; rotation BLOCKED on owner |
| A2 | Critical Next.js advisories | FIXED + VERIFIED |
| A3 | Unconfirmed `updateEmail` server action exposed | FIXED + VERIFIED |
| A4 | Password reset kept existing sessions | FIXED + VERIFIED |
| A5 | Invited users could not accept via email sign-up (no session) | FIXED + VERIFIED (browser E2E: invite → verify → join → dashboard) |
| A6 | 9 more docs/changelog links → 404 | FIXED |
| A7 | Supplier id not tenant-checked on parts | FIXED |
| A8 | Public invoice terms URL unvalidated | FIXED |
| A9 | Upgrade page called "Large" "Enterprise"; 6 hard-coded pricing copies | FIXED (single source + test) |
| A10 | `WRMS_CRON_MODE`/`CRON_SECRET` could never reach the Amplify runtime | FIXED |
| A11 | `check:tenancy` was masking a finding | FIXED |
| A12 | `seed:demo` & other tsx scripts broken | FIXED |
| A13 | `html lang="en"` / og `en_US` on an AU site | FIXED |
| A14 | No reduced-motion support | FIXED |
| A15 | "Self-hosted" claimed on marketing; README says none | NEEDS DECISION |
| A16 | Password policy client-only and inconsistent; its message key missing in all locales | FIXED + VERIFIED |
| A17 | Billing "unpaid/partial" filters included voided invoices while the summary excluded them | FIXED |
| A18 | Monthly "Collected" bucketed by job date, not payment date | NEEDS DECISION (accounting rule) |
| A19 | Google Analytics sent share-link tokens and app URLs to Google (Security S15) | FIXED + VERIFIED |
| A20 | Realtime socket retried every 3 s forever against a 426 endpoint (S17) | FIXED + VERIFIED |
| A21 | Accessibility gaps on key pages; all 7 audited now 100 | FIXED + VERIFIED |
| A22 | Onboarding audit-log failures silently swallowed | FIXED (now logged) |
| A23 | 58 dropdowns + 11 popover pickers had no accessible name | FIXED + VERIFIED (test + Lighthouse 100) |
| A24 | Vehicle page loaded every customer (unbounded) on each view | FIXED (loaded on dialog open) |
| A25 | Sign-up password hint understated the rule | FIXED |

## Database changes

- Migration `20260924000000_two_factor_plugin_columns`: `ALTER TABLE two_factor ADD COLUMN IF NOT EXISTS` `verified BOOLEAN DEFAULT true`, `failedVerificationCount INTEGER DEFAULT 0`, `lockedUntil TIMESTAMP(3)`. Additive, idempotent, no data rewritten. `prisma migrate diff` against the migrated DB: empty.
- No indexes added (traces showed latency-bound sequential queries, not slow queries).
