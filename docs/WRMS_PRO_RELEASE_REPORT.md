# WRMS Pro — Release Report (2026-09-24)

## Final release status

**NOT RELEASE READY**

The code in this working tree is materially better and verified locally, but
three blockers cannot be fixed in code and each one breaks a core promise in
production:

1. **Committed production secrets** (DB master password, auth secret, Stripe live keys, Google/Turnstile secrets) are in `origin/main` and the RDS instance is publicly reachable.
2. **SES is in sandbox** — new customers cannot receive verification email, so they cannot register (tester issues 1–3).
3. **Compute (Stockholm) and database/storage (Virginia) are on different continents** — the root of the slow sign-in, navigation, images and vehicle save (issues 4–6, 20). The code changes halve the round trips; the distance remains.

Once 1–2 are done and this tree is deployed with the migration, the status can
be re-assessed as RELEASE READY WITH DOCUMENTED NON-BLOCKING FOLLOW-UP
(3 is a performance, not correctness, blocker).

## Owner actions (in order)

1. **Rotate every secret in `src/lib/env.ts` history**: RDS master password (then update Amplify `DATABASE_URL`), `BETTER_AUTH_SECRET` (signs everyone out), Stripe secret + webhook secret (Stripe dashboard), Google OAuth client secret, Turnstile secret. Restrict RDS to the Amplify egress / make it private. Then purge history (`git filter-repo` for `src/lib/env.ts` and `db-credentials.json`), force-push, and confirm the GitHub repository's visibility.
2. **SES:** verify the domain `wrmspro.com.au` (Easy DKIM CNAMEs in Route 53, SPF include, DMARC record); set the From to `noreply@wrmspro.com.au` in Admin → email settings; request **production access** (leave sandbox) in the Amplify-side account/region actually used. Validate: sign up with a fresh external address → mail arrives → link signs in.
3. **Deploy** this tree; run `npx prisma migrate deploy` against production (adds 3 nullable/defaulted columns to `two_factor`). Validate: Settings → Account → enable 2FA with an authenticator app → sign out → sign in with code.
4. **Region:** move the Amplify app to us-east-1 (quick) or move DB+S3+app to ap-southeast-2 (best for Australian users).
5. Set `WRMS_CRON_MODE=external` + `CRON_SECRET` in Amplify and create the EventBridge schedules (`docs/operations/scheduled-jobs.md`).
6. Optional: set `NEXT_PUBLIC_DOCS_PUBLISHED=true` / `RELEASE_NOTES_URL` once docs/changelog exist.
7. **Images (issue 6):** set `STORAGE_SIGNED_REDIRECT=true` (with `STORAGE_DRIVER=s3`, `S3_BUCKET_NAME`, `S3_REGION`) and redeploy — the CSP is computed at build time, so it must be set before the build. No bucket CORS change is needed for `<img>`/`<video>`. Validate: open a vehicle with photos → the image request is a 302 to `*.s3.*.amazonaws.com` and the photo shows.
8. **CSP:** set `CSP_ENFORCE=true` after one pass through staging with the browser console open (verified locally with 0 violations). Roll back by unsetting it.

## Executive summary

**Broken → fixed and verified locally:** registration/verification UX (blank address, fake "sent", logged-out landing, no resend from sign-in, invitations), 2FA (500 on every enable — schema drift), email change (redirected to localhost in production; spinner stuck; no re-auth; bypassable action), password recovery (sessions not revoked), revenue/outstanding (overpayments cancelling debt), supplier inventory (no supplier field), video playback (mislabelled untranscoded files), Read-more 404s (12 call sites), URL validation, Work Board edit discoverability, inspection dialog dead-ends, critical Next.js CVEs, pricing duplication.

**Follow-up pass:** Google Analytics no longer receives share-link tokens or app URLs; password rule enforced server-side; auth logs scrubbed of secrets; realtime socket retry storm stopped; webhook verification audited (pass); 7 key pages at Lighthouse accessibility 100.

**Measured:** admin pages −40 % to −55 % TTFB at 100 ms simulated DB latency (16 of 17 routes); vehicle detail −20 %.

**Blocked / needs follow-up:** see above and the matrix.

## Tests executed (exact commands, final state on Next 16.3.6)

| Command | Result |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npx next build` | exit 0 |
| `npx vitest run` | **222 files / 3277 tests passed** (baseline: 4 failing) |
| `npm run check:tenancy` / `check:tenant-escape` / `check:queries` / `check:network-in-tx` / `check:deps` / `check:tenant-conversion` / `check:env` | all exit 0 (`tenant-conversion` and `env` failed at HEAD — fixed) |
| `node twofa-e2e.mjs` (local prod build) | 12/12 |
| `node recovery-e2e.mjs` | 9/9 |
| Browser: sign-up → verify → onboarding | pass |
| Browser: 20× login/logout loop | 0 session failures; limiter 429 after 10 bursts |
| Browser: email change (no pw / wrong pw / correct → confirm) | pass; DB + sessions + old-address mail verified |
| Browser: supplier → add part → DB link | pass |
| Browser: webm + mov upload → decode in Chromium | pass |
| Browser: Work Board popover actions | pass |
| New regression tests | revenue-vs-collection (14), normalize-url (18), pricing-locked (8), committed-env (2), sign-in unverified (1), account re-auth (4), confirm-email origin/sessions/notice (2), password-policy (13), reset-password policy (1), redact-log-text (4), analytics-url + GA gating (15), ws-backoff (5), supplier ownership (3) |
| Lighthouse (axe) | `/`, `/auth/sign-in`, `/dashboard` (desktop+mobile), `/customers`, `/vehicles/[id]`, `/inventory`, `/work-board`, `/settings/team`, `/audit-log`, `/settings/localization`: accessibility **100** on all |
| Browser: invitation flow | invite → email → sign up → verify → join → dashboard; DB membership + accepted |
| Browser: supplier website | `www.abc.com` stored as `https://www.abc.com`; `javascript:` refused |
| Browser: GA gating | homepage loads GA; share link + sign-in: 0 Google requests |
| curl: weak password on sign-up API | HTTP 400 (was accepted) |
| Enforced CSP (production build) across public, auth, share, app pages | 0 violations |
| MinIO: signed file redirect (302, headers, stable URL, 401/403 before signing, tampered sig 403, 206 ranges, browser image+video under enforced CSP) | all pass |

Not run: full mobile-device E2E, second browser engine, manual screen-reader pass, tests against production.

## Files changed (grouped)

- **Auth/email:** `src/lib/auth.ts`, `src/lib/pending-verification.ts` (new), `src/lib/app-url.ts` (new), `src/app/(public)/auth/{sign-in/sign-in-form.tsx, sign-up/sign-up-form.tsx, verify-email/page.tsx}`, `src/features/settings/Actions/accountActions.ts`, `src/app/(authenticated)/settings/account/account-settings.tsx`, `src/app/api/public/confirm-email-change/route.ts`
- **2FA/DB:** `prisma/schema.prisma`, `prisma/migrations/20260924000000_two_factor_plugin_columns/`
- **Money:** `src/features/invoices/Lib/invoiceAmounts.ts`, `src/features/reports/Lib/reportQueries.ts`, `src/features/billing/Actions/billingActions.ts`
- **Pricing:** `src/lib/pricing.ts` (new) + homepage, pricing page, subscription settings, Stripe webhook, both onboarding actions
- **Performance:** `src/lib/cached-session.ts`, `src/lib/get-layout-data.ts`, `src/app/(authenticated)/layout.tsx`, `src/features/tire-hotel/Lib/tireHotelSettings.ts`, `src/app/(authenticated)/vehicles/[id]/page.tsx`
- **Features/UX:** inventory form/actions/client, suppliers client & actions, `JobDetailPopover.tsx`, `NewInspectionDialog.tsx`, `update-banner.tsx`, `docs-link.tsx`, `external-links.ts` + 9 docs-link call sites, `service-files/route.ts`, `normalize-url.ts` (new), payment settings, public invoice page, `globals.css`, `layout.tsx`
- **Security/tooling:** `scripts/generate-env.js`, `src/lib/env.ts`, `scripts/check-tenant-scoping.ts`, `package.json`, `package-lock.json`, `Dockerfile`
- **i18n:** `messages/*/{auth,inspections,settings,inventory,workBoard}.json` (12 locales)
- **Tests:** 11 new files, 4 updated
- **Follow-up pass:** `src/lib/{redact-log-text,password-policy,analytics-url,ws-backoff}.ts`, `src/components/{marketing-analytics,table-actions-head}.tsx`, `posthog-provider.tsx`, `security-headers.ts`, `ui/table.tsx`, `ui/tabs.tsx`, `data-table-pagination.tsx`, WebSocket hooks, 14 list pages, homepage/privacy/terms landmarks
- **Docs:** `docs/WRMS_PRO_*.md` (8), `DESIGN.md`

Nothing has been committed or pushed.
