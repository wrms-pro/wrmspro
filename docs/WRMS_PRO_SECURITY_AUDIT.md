# WRMS Pro — Security Audit

Date: 2026-09-23/24. Scope: authentication, sessions, account recovery, 2FA,
email change, uploads, URLs, tenant isolation of changed code, secrets,
dependencies. No penetration testing against production was performed.

Severity: Critical / High / Medium / Low. Status: FIXED + VERIFIED / BLOCKED / NEEDS FOLLOW-UP.

| ID | Finding | Severity | Evidence | Action | Status |
|---|---|---|---|---|---|
| S1 | **Every production secret is committed and pushed.** `src/lib/env.ts` on `HEAD` and `origin/main` contains DATABASE_URL (RDS master password), BETTER_AUTH_SECRET, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, GOOGLE_CLIENT_SECRET, TURNSTILE_SECRET_KEY. Cause: `npm run build` ran `scripts/generate-env.js` locally, rewriting the tracked file with `.env` values, which was then committed (first in 3f5a8f6, 2026-09-19). Separately, `db-credentials.json` was committed in 9f38b56. The RDS instance is publicly accessible. | **Critical** | `git show HEAD:src/lib/env.ts` / `origin/main` — key names listed; values not reproduced here. | Code: generator now writes only on Amplify/CI builds; tracked `env.ts` restored to the empty stub; CI test `committed-env-is-empty.test.ts` fails if a generated copy is committed. **Rotation and history purge must be done by the owner** (see Release Report). | Code FIXED + VERIFIED · Secrets **BLOCKED (owner action)** |
| S2 | Critical Next.js advisories on 16.3.0: unauthenticated RCE in the Image Optimization API (AVIF) and on Windows-hosted servers (GHSA-2xp9-vwfh-vxw4, GHSA-p293-qw3h-jr36). Also nodemailer (addressparser DoS, domain allow-list bypass) and @tiptap/core (ReDoS, `__proto__` attribute). | **Critical** | `npm run check:deps`, `npm audit --omit=dev` | next 16.3.0 → **16.3.6** (patch, pinned exact), nodemailer 9.1.1, tiptap updated in range. Gate: 0 unreviewed high/critical. Re-verified: tsc, build, 3222 tests, 2FA and recovery E2E. | FIXED + VERIFIED |
| S3 | Unconfirmed email change: `updateEmail` server action changed the address immediately with no confirmation; exported from a `"use server"` module it is a public endpoint any session could call — account takeover path via password reset to the new address. | **High** | Code review; UI used it only in a dead branch. | Removed. Guard test asserts it stays gone. | FIXED + VERIFIED |
| S4 | Email change required no re-authentication. | **High** | Code review. | Current password required for credential accounts (`auth.api.verifyPassword`); old address notified on completion; **all sessions revoked**. | FIXED + VERIFIED (browser + unit) |
| S5 | Password reset did not revoke existing sessions. | **High** | E2E: session A survived before the change. | `revokeSessionsOnPasswordReset: true`. | FIXED + VERIFIED (E2E 9/9) |
| S6 | Email-change confirmation redirected to `https://localhost:3000` in production (redirect built from `request.url`, the Lambda's internal host). Functional break; no open redirect. | Medium | `curl` against production. | `appUrl()` from configured origin. | FIXED + VERIFIED |
| S7 | Inventory part create/update accepted any `supplierId` (cross-tenant reference; would print another workshop's supplier). | Medium | Code review. | `assertSupplierInOrg` on create and update. | FIXED (code) |
| S8 | Payment "terms of sale" URL stored unvalidated and rendered as a link on the **public** invoice page. React 19 neutralises `javascript:` hrefs, so not exploitable today. | Low (defence in depth) | Code review. | `normalizeWebsiteUrl` on save and at render (http(s) only). | FIXED + VERIFIED (unit) |
| S9 | HTML injection: user name inserted unescaped into email-change mail. | Low | Code review. | `escapeHtml`. | FIXED + VERIFIED (unit) |
| S10 | 2FA crash logged the row including the **encrypted** TOTP secret and backup codes (encrypted with BETTER_AUTH_SECRET, which is leaked — S1). | Medium | Server log during repro. | Root cause (schema drift) fixed; better-auth's logger now goes through the app logger with `redactLogText` (drops Prisma argument dumps, key=value secrets, long hex/token strings). 4 tests built from the captured error. | FIXED + VERIFIED |
| S11 | Verification email send failures were swallowed; resend reported success. | Medium (availability/trust) | Browser repro. | Logged with provider error; surfaced on resend; cooldown only after a successful send. | FIXED + VERIFIED |
| S12 | Rate limiting: better-auth per-IP rules (sign-in 3/10 s; reset 3/60 s) are in-memory per Lambda container; client IP from `x-client-ip` resolved in `src/proxy.ts`. | Info | Code + local 429s observed. | None. Verify in production logs that no "could not determine a client IP" warning appears. | NEEDS FOLLOW-UP (prod logs) |
| S13 | Google Analytics / Ads tags load without a consent step (observed `_ga` cookies on first load). | Low (privacy/compliance) | Browser cookies. | Consent banner not added — business/legal decision (Australian Privacy Principles). GA is now limited to marketing pages (S15). | NEEDS DECISION |
| S14 | SES sender `admin.car365@gmail.com` — a personal gmail.com address as the From for transactional mail; fails DMARC alignment via SES. | Medium | `aws sesv2 list-email-identities`, seed script. | Owner action: verify the `wrmspro.com.au` domain (DKIM/SPF/DMARC), use `noreply@wrmspro.com.au`. | BLOCKED (owner action) |
| S15 | **Google Analytics ran on every page, including the signed-in app and public share links**, sending full URLs to Google. A `/share/invoice/<org>/<token>` URL is the only credential needed to read a customer's invoice; customer/vehicle URLs and `?invite=` tokens went too. | **High** (secret disclosure to a third party) | GA tag in the root layout; browser: share page made Google requests. | GA moved to `MarketingAnalytics`: loads only on marketing pages + sign-up, never reports query strings, sets Google's `ga-disable-<id>` opt-out on any other page. PostHog URLs redacted (`before_send` + `redactAnalyticsUrl`). CSP allows the GA hosts. | FIXED + VERIFIED (browser: share page and sign-in → 0 Google requests; homepage loads GA; 15 tests) |
| S16 | Password rule enforced only in the sign-up page's JavaScript; the API accepted any 8+ characters on sign-up, reset and change. | Medium | curl sign-up with `password1` accepted before. | Shared `password-policy.ts`; better-auth `before` hook on `/sign-up/email`, `/reset-password`, `/change-password`. Existing passwords unaffected. | FIXED + VERIFIED (curl → HTTP 400; 13 tests) |
| S17 | Realtime WebSocket (answers 426 in production) retried every 3 s forever from every open app tab — a request and an auth check each time. | Medium (availability/cost) | curl prod ws → 426; hook code. | Exponential backoff with jitter (cap 60 s); a socket that never opened gives up after 6 tries. | FIXED + VERIFIED (5 tests) |
| S18 | Report-only CSP did not list the analytics hosts the site loads; enforcing it would silently break analytics. | Low | Lighthouse `inspector-issues`. | Hosts added. Zod's JIT probe (`new Function`) raised an eval violation on every page that parsed a schema; `z.config({ jitless: true })` removes it with validation unchanged. Enforced CSP then run on a production build across public, auth, share and app pages: **0 violations**. | FIXED + VERIFIED (Best Practices 96 → 100 on `/`). Recommend `CSP_ENFORCE=true` after one staging pass. |
| S19 | Billing status filters included voided invoices while the summary excluded them. | Low | Code review. | `voided_at IS NULL` on all three filters. | FIXED (SQL run against schema; test) |
| S20 | Signed storage URLs (new delivery path for issue 6) could leak access if issued before the checks or cached past expiry. | Medium (design) | Code review + tests. | URL issued only after auth, org, category-permission and traversal checks; 1 h lifetime, redirect cached 5 min; `Referrer-Policy: no-referrer`; SVG/PDF/text keep `attachment`; CSP opens only this bucket's hosts for `img-src`/`media-src`, never script/connect. Off by default. | VERIFIED (unit 9/9 + MinIO E2E) |
| S21 | Custom-role permissions are read on the module client. Under RLS (not yet enabled) the read returns nothing. | Low (future) | `check:tenant-conversion`. | Confirmed fail-closed: authorisation keys off `roleId`, so a missing role grants nothing (never escalates). Recorded in the gate's RLS switch-over checklist with the migration. Also converted `getFeatures` (self-hosted) and `dismissFeatureHint` to `withTenant`; the gate, failing at HEAD, now passes. | DOCUMENTED |

## Webhooks (audited — PASS)

| Endpoint | Verification |
|---|---|
| `/api/webhooks/subscription` (Stripe billing) | Signature over the raw body; refused without it |
| `/api/webhooks/stripe` (invoice payments) | Body only picks the org's credentials; then signature check, or re-fetch of the session from Stripe — the body is never trusted |
| `/api/webhooks/paypal`, `/vipps` | Payment re-verified with the provider API |
| `/api/webhooks/telegram/[org]` | Secret header, constant-time comparison |
| `/api/webhooks/whatsapp/...` | Adapter signature verification |
| `/api/webhooks/sms/*` | Per-org secret in the URL (consider provider signatures later) |

## Verified controls (PASS, with evidence)

- 2FA: wrong password cannot enable; wrong TOTP rejected; password alone gives no session; backup codes are single-use (E2E 12/12).
- Password reset: identical response for known and unknown emails (no enumeration); token single-use (E2E).
- Email-change token: stored hashed, timing-safe comparison, single use (DB row deleted — verified).
- Tenancy gates `check:tenancy`, `check:tenant-escape`, `check:network-in-tx`, `check:queries`: pass. `check:tenancy` had been masking a violation behind two stale exceptions; after removing them it found `onboarding/page.tsx` (cross-tenant by design, restricted to the user's own email) — documented in the allowlist.
- Uploads: magic-byte sniffing, extension allowlists, size checks before read, nosniff + sandbox CSP on served files (existing; video MIME now truthful).

## Not audited in this pass

Webhook signature schemes for every provider, full RLS enforcement (the app
connects as a role that bypasses RLS — documented by the project itself),
Stripe billing flows end to end. CSP enforcement is verified locally (S18) but production still sends report-only until `CSP_ENFORCE=true` is set.
