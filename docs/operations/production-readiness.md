# Production readiness — September 2026 audit

What the audit of 13–14 September 2026 changed in code is in the git history.
This page is the part that is not code: the things an operator has to do, in
the order to do them, and how to know each one worked.

## Before the next deploy

### 1. Rotate the RDS password

`db-credentials.json` — username, endpoint, database and password for the
production RDS instance — was committed in `9f38b56` and deleted in `b51fe33`.
Deletion does not remove it from history; anyone with read access to the
repository can run `git show 9f38b56:db-credentials.json`. The instance is
publicly reachable (see `provision-rds.ps1`).

1. In RDS, modify the instance's master password. Apply immediately.
2. In Amplify → Environment variables, update `DATABASE_URL`. Redeploy.
3. Confirm the app is up, then purge the file from history:

   ```bash
   git filter-repo --invert-paths --path db-credentials.json \
     --path auth_logs.txt --path build_log_url.txt
   git push --force --all && git push --force --tags
   ```

   Everyone with a clone re-clones. Then rotate the password once more, because
   the interval between the leak and step 1 is unknown.
4. Confirm the GitHub repository is private.

### 2. Deploy, then verify three things that cannot be verified locally

```bash
# Edge caching of the marketing pages. Run twice; the second must be a Hit.
curl -sI https://www.wrmspro.com.au/ | grep -i -E "x-cache|cache-control"
```

If the second request is still `Miss from cloudfront`, Amplify's cache policy
is not honouring `s-maxage` — check the distribution's cache policy and that
`Cache-Control` is in the origin response (it is set by `next.config.ts`).

**Google sign-in.** Sign in once with a real Google account. The callback URL
`https://www.wrmspro.com.au/api/public/auth/callback/google` must be registered
in the Google Cloud Console for the OAuth client; if only the apex domain is
registered, Google refuses the redirect.

**Outbound TLS.** `scripts/generate-env.js` no longer defaults
`NODE_TLS_REJECT_UNAUTHORIZED` to `0`, so certificate verification is on for
every outbound HTTPS call. Send one email and make one Stripe call from the
deployed app. If either fails with a certificate error, some integration
relies on a certificate that does not verify: set the variable explicitly in
Amplify as a stopgap and fix the certificate.

### 3. Move the scheduled jobs out of the Lambda

See [scheduled-jobs.md](./scheduled-jobs.md). Until this is done, scheduled
messages, webhook retries and reminders run only while a Lambda container
happens to be warm.

## First week

- **Error tracking.** There is none; errors have been read by pulling log
  files by hand. The `sentry` Claude Code plugin or CloudWatch alarms on Lambda
  errors and RDS `DatabaseConnections` are the minimum.
- **RDS backups.** Confirm automated backups and point-in-time recovery are on
  for the instance. The application's `backup-heartbeat` endpoint watches an
  application-level backup; it does not cover the database.
- **Enforce the CSP.** It has shipped report-only since it was introduced and
  now reports to `/api/public/csp-report` (one `content security policy
  violation` warning per report in the server log). After a release cycle with
  no unexpected reports, set `CSP_ENFORCE=true`.
- **Secrets at build.** `scripts/generate-env.js` writes every secret into the
  tracked file `src/lib/env.ts` during the Amplify build. A local run followed
  by a commit puts them in git again. Either point the script at a gitignored
  file the tracked one re-exports, or add a pre-commit check that refuses a
  non-empty `generatedEnv`.

## Known limits recorded by the audit

- `pg@9` will remove support for concurrent `client.query()` on one
  connection. Sixteen places (`calendarActions`, `purchaseOrderActions`,
  `notificationActions`, the dashboard page, …) run `Promise.all` inside a
  single `withTenant` transaction and depend on pg 8 queueing them. Do not bump
  the `pg` major until those are serialised or split across transactions.
- `UNASSIGNED_MEMBER_ACCESS` in `src/lib/permissions.ts` is `'full'`: a member
  with no custom role passes every permission gate. The comment there records
  the migration flipping it needs.
- The Prisma pool is five connections per Lambda container
  (`src/lib/db.ts`). A `db.t3.micro` allows roughly 85; past a dozen warm
  containers, put RDS Proxy in front.
- 43 files in the repository root are build logs, one-off fetch scripts and
  SQL dumps (`build*.log`, `job*_build_log.txt`, `fetch-job-*.js`,
  `patch*.py`, `auth_logs.txt`, `recent-errors.txt`, …). Some contain request
  logs. Delete and gitignore.
