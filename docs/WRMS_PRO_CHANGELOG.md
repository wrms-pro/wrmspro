# WRMS Pro — Changelog (production-readiness pass, 2026-09-24)

## Security
- Stop baking secrets into the tracked `src/lib/env.ts` on local builds; restore the empty stub; CI test guards it.
- Upgrade Next.js 16.3.0 → 16.3.6 (critical RCE advisories), nodemailer → 9.1.1, tiptap patch updates.
- Remove the unconfirmed `updateEmail` server action; require current password for email change; revoke all sessions and notify the old address when an email change completes.
- Revoke all sessions on password reset.
- CSP can now be enforced safely (`CSP_ENFORCE=true`): Zod runs jitless so it no longer trips `unsafe-eval`; storage hosts are allowed only when signed delivery is on.
- `getFeatures` (self-hosted) and feature-hint dismissal moved into tenant transactions; the custom-role read is recorded on the RLS switch-over checklist (fails closed).
- `.env.example` rebuilt: it had UTF-16 lines appended and was missing 20 variables the code reads (`check:env` now passes).
- Verify supplier ownership on inventory create/update.
- Normalise/validate the public terms-of-sale URL; escape user names in email HTML.

## Authentication & email
- Verification: show and resend to the right address; real errors; cooldown only after a successful send; `sendOnSignIn`; auto sign-in after verification into onboarding; invitations carried through verification.
- 2FA: add the columns better-auth's two-factor plugin requires (migration `20260924000000_two_factor_plugin_columns`) — enabling 2FA no longer returns 500.
- Email-change confirmation redirects use the configured app origin (production sent users to `localhost:3000`).

## Money
- Outstanding computed per record, never negative (billing summary and revenue report); unpaid excludes $0 records.
- Pricing: single source `src/lib/pricing.ts`; values unchanged and locked by test.

## Performance
- Shorter auth/layout critical path (membership role lookup only when needed, parallel plan/tire-hotel reads, merged settings query, early broadcast/support reads): admin pages −40 % to −55 % TTFB at 100 ms simulated DB latency.
- Vehicle page: one parallel wave.
- `WRMS_CRON_MODE` and `CRON_SECRET` now reach the Amplify runtime.

- Optional signed direct-storage delivery for images and video (`STORAGE_SIGNED_REDIRECT=true`): authorise, then 302 to a presigned S3 URL; `S3_ENDPOINT` supports S3-compatible stores.

## Features / UX
- Supplier picker in inventory parts; "Add part from this supplier".
- Work Board: "Edit job" primary action; "Remove from board".
- Inspection dialog explains empty templates / load failures.
- Docs/changelog links hidden until published (no more 404 "Read more").
- Videos that cannot be transcoded keep their real type and play.
- Website URLs accept `www.example.com`.
- `lang="en-AU"`, OpenGraph `en_AU`; global reduced-motion.

## Tooling
- `npm run seed:demo` and other tsx scripts work again (`--conditions=react-server`).
- `check:tenancy` stale exceptions removed; `check:deps` Dockerfile pin aligned.

## Follow-up pass (same day)
- Security: Google Analytics limited to marketing pages (no share tokens, app URLs or query strings to Google); PostHog URLs redacted; CSP allows the analytics hosts in use; better-auth logs scrubbed of secrets; password rule enforced server-side on sign-up/reset/change; realtime socket backs off and stops against an unavailable endpoint; billing filters exclude voided invoices; onboarding audit failures logged.
- Webhook signature handling audited (all paths pass).
- Accessibility: 7 key pages to Lighthouse 100 via shared fixes (table headers, tabs, colour tokens, action-column labels, select/photo labels, `<main>` landmarks).
- Missing `common.errors.passwordComplexity` string added (sign-up showed a raw key).
- Lint: all changed files clean.

## Third pass
- Accessibility: all 78 dropdowns and 11 popover pickers named (labels connected or translated aria-labels), guarded by a test; settings card headings fixed; Lighthouse 100 on team, audit log, localization.
- Vehicle page: customer list and inspection templates load when their dialog opens (was: every customer, every view).
- Sign-up password hint states the real rule (12 locales); supplier website placeholder.
- Verified in browser: invitation sign-up flow end to end; supplier website normalisation and refusal.
