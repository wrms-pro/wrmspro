# Known limits

Measured, not assumed. Each entry says what was counted, how, and what the
number does *not* mean. Anything here that is a risk rather than a fact says so
plainly and says what would close it.

---

## 1. Unbounded queries: one endpoint, not two hundred

The Phase 0 audit recorded **"74% of 285 `findMany` calls have no `take`"** and
listed *mandatory pagination* as the fix for risk R11. The percentage is
roughly right and the conclusion drawn from it is wrong. A query for one
vehicle's service history does not need a row limit, because the vehicle bounds
it. What matters is a query bounded by neither a limit nor anything in its
filter.

Counted across 282 call sites, excluding the generated Prisma client:

| What bounds it | Sites |
|---|---|
| An explicit `take` or `cursor` | 75 |
| A parent id — one vehicle's parts, one quote's lines | 107 |
| A date window | 13 |
| Only `organizationId` | 79 |
| A status flag | 1 |
| **Nothing at all** | **7** |

The seven bounded by nothing are all configuration lookups — `systemSetting`,
`appSetting`, `customFieldDefinition`. They are bounded in practice by how many
settings exist, which is tens.

Of the 79 bounded only by the tenant, most are small per-organisation tables:
settings, roles, technicians, work bays, webhooks, warehouses, report
schedules, inspection templates. The ones on tables that grow for as long as a
workshop trades fall into two groups, and both are deliberate:

- **Deletion paths** (`deleteContent`, `delete-user-data`) must be complete. A
  paginated delete that stops early leaves data behind, which is worse than
  slow.
- **The backup export** must also be complete — see below, because completeness
  is exactly what makes it a problem.

**So R11 is not 200 queries needing pagination. It is one endpoint.** Adding
`take` to the rest would be busywork, and to the deletion paths it would be a
bug.

### How this was measured, and what it is worth

A source scan, classifying each `findMany` by what appears in its `where`. It
is not a proof: it cannot tell how many rows a filter actually admits, and it
reads text rather than types.

Two of its own bugs were found by hand-checking samples against it, which is
the only reason the numbers above are not the first ones it produced:

- It required `id:` with a colon, so `where: { vehicleId }` — the shorthand
  form, and the common one — looked unbounded. That alone accounted for 55
  sites.
- It tested for an id before testing for a date, so every date-ranged report
  landed in the tenant-only bucket. `queryServiceReport` filters explicitly on
  `startDateTime` between two dates and was still reported as unbounded.

Treat the table as a guide to where to look, not as an audit.

---

## 2. The backup export builds the whole archive in memory

`src/app/api/protected/backup/export/route.ts` is a real risk on a shared
instance, and it is not fixed.

For one organisation it reads every row of every table into JavaScript objects,
serialises them with `JSON.stringify(backup, null, 2)`, reads every uploaded
file into a `Buffer`, adds all of it to a `JSZip` instance, and calls
`generateAsync` to produce one more buffer holding the finished archive. Only
then does it respond.

Peak memory is therefore roughly: every row, plus a pretty-printed JSON string
of every row, plus every uploaded photo, plus the compressed copy of all of it.
Nothing streams and nothing is bounded.

**Why this matters beyond one request.** Node runs the whole application in one
process. A workshop with several years of history and job photos clicking
*Export* can exhaust the container's memory, and what dies is the process
serving every other tenant on that instance.

### Why it is not fixed here

The fix is to stream: hand `zip.file` a read stream per attachment rather than
a `Buffer`, and pipe `generateNodeStream()` into the response instead of
buffering the result. Both are small changes to write and neither can be
verified on this machine — there is no database, no uploaded files, and no
backup test of any kind to catch a regression. A backup path that has been
rewritten but never exercised is worse than a slow one: the failure shows up on
the day someone needs to restore.

**Before this is considered production-ready, it needs an export/import
round-trip test against a real database with real attachments, and then the
streaming change, in that order.**

The one-line half-measure — dropping `null, 2` to halve the JSON string — was
deliberately not taken. It reduces the peak by a fraction while leaving the
attachments, which dominate, exactly as they are, and it would make the archive
harder for a human to inspect during a restore. It reads as progress without
being any.

---

## 3. Server-side dates are grouped by UTC, not by the workshop's day

Client components now derive calendar dates from the reader's own timezone,
enforced by `src/__tests__/lib/client-dates-are-local.test.ts`. Server code
still uses UTC, in two places where it changes what a number means:

- `reports/Actions/reportActions.ts` and `reports/Lib/reportQueries.ts` group
  rows by `toISOString().split('T')[0]`.

For a workshop in Auckland, a job finished at 09:00 Tuesday is stamped Monday
in UTC; for one in Los Angeles, a job at 18:00 Monday is stamped Tuesday. A
daily sales report therefore attributes work to the wrong day for part of every
day, and a "yesterday" total can be missing several hours of trade.

**This cannot be fixed without deciding what timezone a workshop is in, and
that is not stored anywhere.** There is no timezone field on `Organization`.
`formatDate` accepts one, so the display half was anticipated; nothing supplies
it. Until an organisation has a timezone, UTC is at least consistent and
predictable, which is why it has been left rather than replaced with the
server's own timezone — that would make reports depend on which region the
container happens to run in.

**Timesheets are the exception, and the pattern for fixing the rest.** The
workshop's zone *is* now stored -- `SETTING_KEYS.TIMEZONE`, backfilled from the
first browser to visit (`TimezoneBackfill`) and editable under Localization.
Business → Timesheets reads it and does every range boundary, day grouping and
midnight split in it, through `src/lib/timesheet-time.ts` (tested across
Auckland, Los Angeles and a Sydney daylight-saving day). A workshop with no zone
set is calculated in UTC and the page says so. The reports above could move to
the same helper; they have not yet, so the Technicians report and the
Timesheets page can still disagree about which day an entry near midnight
belongs to.

The remaining UTC uses are deliberate and harmless: archive and report
filenames, prose inside a generated description, an AI prompt, and the
"already warned today" key in the licence cron, where a globally consistent day
is exactly what is wanted.

---

## 4. Accessibility gaps that are recorded rather than closed

Detail and reasoning live in `src/__tests__/a11y/form-controls-have-names.test.ts`,
which enforces what *is* closed. In short:

- **71 inputs and 13 textareas are named only by their `placeholder`.** That
  name disappears the moment someone types. Replacing it means adding visible
  labels, which is a design decision rather than a wiring one.

Two entries that used to be here are now closed, both by the thing that was
blocking them: strings in twelve locales.

- ~~The hour and minute fields of the datetime picker have no name.~~ Closed.
  `DateTimePicker` takes a `timeLabels` prop, threaded to the inputs'
  `aria-label`. Supplied by the caller rather than defaulted inside the
  component, because every other primitive in `components/ui` leaves its
  strings to the caller — and a default would ship an English word to eleven
  other locales. Both callers pass it, and a test asserts every
  `<DateTimePicker>` in each of them is labelled, since "the caller can supply
  a name" was already true and no caller ever did.
- ~~The five hand-rolled lightboxes are not announced as dialogs.~~ Closed.
  All five carry `role="dialog"`, `aria-modal="true"` and a translated
  `aria-label`. The name is not decoration: `role="dialog"` without one is its
  own failure, which is why they previously had neither half. Tested at source
  level alongside the existing Escape and focus-trap checks, and the
  name assertion is mutation-tested against a hardcoded English string.

## 5. The restore drill runs against demo data, not production volumes

`scripts/backup-restore-drill.sh` runs on every pull request: it dumps the
seeded CI database, drops the schema, restores, and fails unless the row
counts, the monetary totals, the row-level security policies and the
`FORCE ROW LEVEL SECURITY` flags all come back identical. That is a genuine
executed rehearsal, and it replaced a procedure that had only ever been
written down.

What it does not tell you:

- **How long a real restore takes.** The seed is small. Restore time is the
  number that matters during an incident, and it is unknown for any realistic
  database size. Until someone runs this against a production-sized dump, the
  recovery time objective is a guess.
- **Whether the application-level JSON export round-trips.** Section 1 of
  `docs/backup-restore.md` describes a per-tenant export and import that the
  drill does not touch. Its coverage is source-level — `backup-manifest.test.ts`
  checks that every organisation-scoped model is in the manifest and that the
  export writes and the import reads the same keys — which catches a model
  nobody remembered to add, and not a mapping that is wrong.
- **Anything about the storage the dump lands on.** No retention policy, no
  off-site copy, no restore-from-cold test. The drill proves the dump is
  faithful; it says nothing about whether a copy of it will exist when needed.

The first of these is the one worth doing next, and it needs a production-sized
database rather than any code.

---

## 6. R12 is not what the register says it is

The Phase 0 risk register carries **R12 — "5-min session cache delays
revocation"**, severity MEDIUM, mitigated by "explicit invalidation on role
change". Measured against the code, the risk as written does not exist and the
mitigation is therefore not needed.

What was measured, and where:

| Read | Where | Freshness |
|---|---|---|
| Role, roleId, every permission row | `getCachedMembership`, React `cache()` | per request |
| `isSuperAdmin` | `db.user.findUnique` in `withAuth` | per call |
| Who is asking (session + user record) | Better Auth `cookieCache`, `maxAge: 5 * 60` | up to 5 minutes old |

React's `cache()` is per-request memoisation, not a TTL. So unticking a
permission, deleting a role, changing someone's role, or removing them from the
organisation is effective on their next request — there is nothing to
invalidate.

### What the cookie cache does delay

One thing, and it is narrower than the register implies: **a session revoked
server-side stays usable for up to five minutes on the browser holding it.**
Signing someone out from another device, or an administrator killing a session,
does not take effect until the cached cookie expires.

Two cases that look like they belong here and do not:

- **A deleted user** is locked out at once. `db.user.findUnique` returns null
  and `getCachedMembership` finds no membership, so the request fails on "No
  organization found" regardless of the cookie.
- **A member removed from the organisation** is locked out at once, for the
  same reason.

The lever is `cookieCache.maxAge` in `src/lib/auth.ts`, and lowering it trades
a database read per request for a shorter window. It has not been changed,
because five minutes of a *revoked session* is a different order of problem
from five minutes of *retained permissions*, and the register was describing
the second.

### Why this is written down rather than just fixed

Because the property that makes it true is invisible and easy to lose.
Wrapping `resolveAuthorization` in a memo, giving `getCachedMembership` a TTL,
or caching permission rows "for performance" would each reintroduce exactly the
window R12 feared — and every test in the suite would still pass, because they
call an action once. `src/__tests__/lib/authorization-is-re-read.test.ts` calls
twice with the role edited in between, and is mutation-tested against a planted
module-level memo.

---

## 7. PDF rendering blocks the event loop, and streaming would not help

Seven routes render PDFs with `renderToBuffer` from `@react-pdf/renderer`:
invoices, quotes, inspections, tire-hotel labels, vehicle service history, and
the two public share routes. The Phase 0 audit lists this under performance
risks as "synchronous, in request path", and it is still true.

### The fix that looks obvious and is not

`@react-pdf/renderer` exports `renderToStream` beside `renderToBuffer`, and the
file-serving route was just converted from a buffer to a stream, so converting
these seven looks like the same change again. It is not, and doing it would be
the "reads as progress without being any" half-measure that section 2 declines
for the backup export.

The dominant cost of a PDF here is **layout**, not the finished bytes. The
renderer must lay out every page before it can emit the first one, and that
work is CPU-bound JavaScript on the one thread that also serves every other
request for every other tenant. `renderToStream` changes when the bytes leave,
not how long the thread is held. An invoice is a few hundred kilobytes — the
buffer was never the problem.

Measured shape of the actual problem: one request rendering a long service
history stalls unrelated requests for as long as layout takes. Nothing in this
repository measures how long that is, which is the first thing worth knowing.

### What would fix it

Rendering off the request thread — a worker process taking PDF jobs off a
queue, which is the Phase 1.4 "worker extraction + queue + DLQ" item and does
not exist. Until it does, this is a known cost rather than a bug, and it scales
with document size rather than with tenants.

### A tempting second non-fix

Caching rendered invoices was considered and declined. An invoice PDF depends
on the record, on organisation settings (logo, layout, currency, locale) and on
the template, so a cache needs invalidation on all three. getting that wrong serves a stale financial document, which is a correctness failure rather than a
slow one — a strictly worse trade than the CPU it saves, for a benefit nobody
here has measured.

---

## 8. Single-instance runtime assumption is actively monitored on boot

WRMS Pro relies on single-process in-memory structures for local file uploads and
SSE realtime fanout (see [ADR-003](../adr/ADR-003-background-jobs.md) and
[ADR-041](../adr/ADR-041-cross-instance-realtime-bus.md)). Scaling AWS Amplify or
container replicas above `1` without externalising those stores causes split-brain
deliveries and stale local attachment paths.

To surface accidental horizontal scaling immediately rather than failing silently,
`src/lib/instance-guard.ts` registers an unexpired heartbeat row in
`instance_heartbeats` (TTL 120s) on Node boot via `src/instrumentation.ts` and
re-checks it on `GET /api/health`:

- If `activeCount === 1`, `/api/health` returns `singleInstance: { ok: true, activeCount: 1 }`.
- If another live instance heartbeat exists (`activeCount > 1`), the runtime emits
  a structured `CRITICAL` log (`SINGLE_INSTANCE_VIOLATION`) and `/api/health`
  surfaces `singleInstance: { ok: false, activeCount, warning: ... }`.
- If `instance_heartbeats` is absent during a pre-migration rollout (`P2021`),
  the guard degrades non-fatally so boot and readiness checks stay up.

---

## 9. Bilingual Arabic documents and per-user locale selection (TorqVoice #723) — Intentionally deferred

Upstream TorqVoice PR `#723` introduces Arabic localization (`ar`), RTL PDF/sheet layout adjustments, Noto Naskh Arabic font assets (>1 MB), and a per-user locale preference stored in the database. During the December 2026 production recovery parity pass, PR `#723` was intentionally **skipped** for WRMS Pro for three reasons:

1. **Zero UI/layout alteration constraint:** Enabling RTL direction switching and adding bilingual document columns changes sheet layout and typography outside the bug-recovery scope.
2. **Australian target market:** WRMS Pro launches in `ap-southeast-2` (`en-AU`, ABN/GST/ACL), with all 12 existing Latin/Cyrillic UI locales (`de`, `en`, `es`, `fr`, `it`, `lt`, `nb`, `nl`, `pl`, `pt-BR`, `ru`, `tr`) already synchronized without extra PDF font bundles.
3. **Minimal migration surface:** Avoiding an unrequested user-locale schema migration keeps production RDS recovery lean until customer demand warrants full RTL verification.

---

## 10. Internal Blog Scheduling & External Integration Credentials

- **Internal blog scheduling (no GitHub Actions or external cron)**: Due scheduled posts (`status = 'scheduled' AND scheduledFor <= now`) are promoted directly by `getPosts()` / `getPost()` in `src/lib/blog.ts`, the Admin Panel's `"Check & Trigger Queue Now"` control, and the in-app `publishBlogCron()` scheduler. No `CRON_SECRET` or external workflow is used for blog publishing.
- **Live OpenAI API quota for auto-blogging**: Production workshops with `blog.ai.autoPublish='true'` will log `WRMS_PRO_ERR_429_OPENAI` cleanly and skip without exceeding the `28s` AWS Amplify API Gateway timeout if their configured OpenAI key has hit quota/billing limits.
- **Integration credentials not yet provisioned by Origo One**: Platform OAuth apps (Xero, QuickBooks, Zoho, Google, Microsoft, Zoom) remain in `"Available"` state until `docs/integrations-blocked.md` credentials are configured or workshops supply their own client credentials.
