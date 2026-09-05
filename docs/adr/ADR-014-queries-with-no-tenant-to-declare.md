# ADR-014: Queries that have no tenant to declare

**Status:** accepted. All four classes are resolved and shipped. Classes 3 and 4 chose to iterate
organisations rather than take an unpoliced connection; `audit_logs` needed one thing more, a policy
arm for the rows that belong to no organisation at all. The four provider webhooks in class 2 remain
documented exceptions by their nature, not pending anything.
**Date:** 4 September 2026, decisions for classes 3 and 4 added 5 September 2026

## Context

ADR-013 decided that every query declares its tenant at the call site, via `withTenant`. That works
for the overwhelming majority: a signed-in request knows which workshop it is acting for, because
the membership cookie says so.

Some queries do not know, and cannot. They fall into three shapes, and each was found the same way
— by converting until something refused to convert.

The failure mode they share is the reason this is written down. A query with no organisation
declared has nothing for `organizationId = current_setting('app.current_organization')` to compare
against. `current_setting(..., true)` returns NULL when the setting is absent, `column = NULL` is
NULL rather than true, and the query matches nothing. **Not an error — nothing.** A share link
returns "not found". A cron job finds no work. Nobody is paged, because from the database's point
of view everything succeeded.

That is the correct behaviour for the policy (fail closed, per ADR-001) and the worst possible
symptom for an operator.

## The four shapes

### 1. Capability tokens — resolved

A share link, a portal magic link, a public inspection view. Possession of an unguessable token is
the authorisation; there is no session and therefore no membership to read a tenant from.

**Twenty-seven queries, all resolved. The resolution was mostly sitting there
already.** Nearly every share route carries the workshop in its own URL —
`share/quote/[orgId]/[token]`,
`share/inspection/[orgId]/[token]`, `portal/[orgId]/auth/verify`. The organisation was known and
simply not being used. Those now declare it and filter on it, so the token is matched *inside* one
workshop rather than across every one of them, which is strictly stronger than what was there
before.

Three paths took only a token and had to be threaded: `createQuoteRequest`, `respondToQuote`,
`submitStatusReportFeedback`. Their calling pages had `orgId`; the parameter travels explicitly, and
TypeScript found every call site when the signature changed.

Two tables stay unpoliced, listed with reasons in `scripts/generate-rls-policies.ts`:

- **`team_invitations`** — accepting an invitation is *how* someone joins an organisation, so the
  row is read before any membership exists to establish one.
- **`customer_sessions`** — the session row is what says which workshop the portal cookie belongs
  to, so it is read before the setting can be made.

Both are the same circularity that already exempts `organization_members`. Both are keyed by
credentials that are the authorisation, and `check:tenancy` enforces that every *other* query on
them filters by `organizationId`.

**One route needed a change, and it was the one that serves customer-facing files. Done.**
`api/public/files/[token]/[...path]` resolves a token against four policied tables in turn --
service records, quotes, inspections, status reports -- because the token could belong to any of
them. Discovering the organisation is the entire purpose of those four queries, and unlike every
other share route there is no `orgId` in the URL to declare instead. Under enforced policies all
four match nothing, and every image and attachment on every share page returns 404.

Excluding those tables is not available: they are the core business tables, and the whole scheme
rests on them being policied.

The route is now `api/public/files/[orgId]/[token]/[...path]`, and the four lookups run inside one
tenant transaction that checks the token *within* the named workshop rather than across all of them.

Safe to make because these URLs are built server-side at render time by `toPublicFileUrl`, a local
helper in each share page, and every one of those pages already had `orgId` in its own route.
Nothing durable pointed at the old shape: the links live only for the life of a rendered page, so
no email or PDF already in a customer's inbox breaks. One directory rename, eight call sites across
four share pages, and the rate-limit allowlist key that names the route.

**Counted correctly, class 1 is 27 queries rather than the 17 first reported** — the original sweep
skipped anything mentioning `organizationId` anywhere in its arguments, which is exactly what a
token-scoped query does when it selects the tenant it just discovered. Same mistake as the gate's,
found the same way.

### 2. Provider webhooks — resolved

A Stripe `customer.subscription.updated` event arrives keyed by Stripe's subscription id. Looking up
which workshop owns it is a lookup no policy can constrain.

**Six queries. Two resolved; four have no equivalent answer.**

Stripe was solvable because the checkout route already sets
`subscription_data.metadata.organizationId`, so every subsequent event carries the workshop with it.
The handlers read it and scope accordingly. (Subscriptions created before that metadata existed
still fall back to the unscoped lookup; that path is marked in the code.)

The other four have nothing to read it from:

- **Twilio, Telnyx and Vonage inbound SMS** — the organisation is found *by its own webhook secret*.
  The secret is the credential, and the lookup is what identifies the tenant.
- **Vipps payment callbacks** — the payment reference carries a service-record id, and the record is
  read to learn which organisation the payment belongs to.

All four are documented exceptions in `scripts/check-tenant-scoping.ts`. They are the shape that
genuinely cannot be scoped, as opposed to the shape that merely was not.

**These four were invisible until the gate was fixed.** `classifyScope` asked whether
`organizationId` appeared anywhere in a query's arguments, and each of these selects the column in
order to return it — so selecting it counted as filtering on it, and all four were filed under
"scoped by organizationId", the one category nobody re-examines. Fixing the classifier to read the
`where` clause surfaced ten such queries. See the note under class 3.

### 3. Platform sweeps — resolved, Option B

Twenty queries across ten cron jobs, and this one had no free answer. A sweep reads across every
organisation *because that is the job*:

| Job | Sweeps | What it does |
|---|---|---|
| `scheduled-messages` | 4 | finds due messages, marks each sent or failed |
| `check-subscriptions` | 3 | reconciles every subscription against Stripe |
| `cleanup-portal-sessions` | 3 | expires sessions, magic links, rate counters |
| `recurring-invoices` | 2 | finds due schedules and advances them |
| `reminder-alerts` | 2 | finds due reminders and marks them sent |
| `report-schedules` | 2 | finds due reports and advances them |
| `check-licenses` | 1 | revalidates every licence key |
| `low-stock-alerts` | 1 | finds organisations that opted in |
| `cleanup-audit-logs` | 1 | age-based retention across all tenants |
| `webhook-deliveries` | 1 | prunes delivered rows |

There is no tenant to declare because the query spans all of them.

**One of these turned out to be worse than a sweep.** `webhook-deliveries` was counted as a
retention cleanup, and the cleanup is indeed harmless — `webhook_deliveries` carries no
`organizationId` and has no policy. But the *delivery worker* in the same feature does
`include: { webhook: true }` to load the URL and the signing secret, and `webhooks` is policied.
With no tenant declared that join returns null, `deliverOnce` returns silently, and the row stays
`inflight` until the stuck-recovery sweep flips it back — forever. Every webhook in the product
would have stopped firing the day the policies came on, with nothing in the logs saying why. Counted
as one line in a table; found only by converting it.

**A note on how this was counted, because two earlier counts were wrong — and so was the gate.**

An earlier pass reported fifteen sweeps across eight jobs, having treated
`select: { organizationId: true }` as evidence the query was scoped. Returning the column is not
filtering on it.

Chasing that turned up the same mistake in `scripts/check-tenant-scoping.ts`, where it mattered far
more: `classifyScope` asked `args.includes('organizationId')`, which is true of a `select`, an
`orderBy` and a `data` block as well as a `where`. **The gate had been reporting zero violations
while ten queries read or wrote across every tenant.** Five of those are the sweeps in the table
above; four are the provider webhooks in class 2; one is `api/public/logo/route.ts`, which serves
whichever workshop's logo it happens to find first.

None of the ten is a new defect — they were all there, and most are legitimate. What was wrong is
that the gate's whole purpose, stated in ADR-001, is to say *which kind of safety* is being relied
on rather than lumping them together, and the misclassification defeated exactly that. A query filed
under `organizationId` is never looked at again.

The classifier now brace-matches the `where` clause. It is written as a scan rather than a regex,
because the obvious word-boundary regex is one backslash away from compiling to
`/wheres*:/`, which matches nothing and silently reclassifies every query in the codebase. That
happened on the first attempt at this fix.

### 4. One user, several organisations — resolved, Option A

Found later than the other three, and by a different route: not by the gate, but by converting the
file. `getMaxOrganizations` in `src/lib/features.ts` asks how many workshops a user may create,
which means asking about the best plan across every workshop they own:

```ts
const subscriptions = await db.subscription.findMany({
  where: { organizationId: { in: ownedOrgs.map((m) => m.organizationId) } },
  include: { plan: true },
})
```

That is correctly scoped as an application filter — it names exactly the organisations the user
owns — and it is the only query of this shape in the codebase. It is also the one shape row-level
security cannot express: `app.current_organization` holds one organisation, and a policy comparing
against it matches at most one of the ids in that list. Called outside any `withTenant`, as it is
today, the setting is absent and the query matches **nothing**.

The failure is quiet and the wrong way round. `subscriptions.reduce(...)` starts from
`PLAN_FEATURES.free.maxOrganizations`, so an empty result is not an error — it is the free plan.
Every owner, including one paying for enterprise, would be told they may not create another
workshop, with nothing in the logs and no exception to trace.

The gate could not see this: `organizationId: { in: [...] }` contains `organizationId` in the
`where`, so it classified as ordinary tenant scoping — the same "filed under the category nobody
re-examines" problem that hid classes 1 and 2, arrived at from a different direction. It now
classifies as `several-organizations` and is counted separately. It does not fail the build,
because the query is correct today.

**A second query fails the same way with a different filter.** `saveDashboardLayout` validates a
dashboard layout against the custom cards the user owns:

```ts
const widgets = await db.dashboardWidget.findMany({
  where: { userId: session.user.id },
  select: { id: true },
})
```

The layout lives on the *user* row and is one layout across every workshop they belong to, so the
cards it has to be validated against are the user's rows in all of them. `dashboard_widgets`
carries an organizationId and does have a policy, so under RLS this returns nothing,
`normalizeLayout` finds no custom cards to keep, and saving quietly drops every one of them.
Recorded at the call site as well as here.

`check:tenancy` files that one under `user-owned`, which is a statement about authorisation — it
cannot return another person's data — and not about whether a policy will let it through. The
classifier now reads `userId` from the `where` and `data` clauses rather than from the arguments as
a whole, for the same reason the `organizationId` check does; the category still means what it
always meant. What tracks the RLS exposure is the conversion count and `check:tenant-escape`: a
query that has not moved into a transaction is a query with no tenant declared.

**The options that were on the table:**

- **A.** Loop with `withTenant` per owned organisation. Correct, and undoes a deliberate fix — this
  code *was* a loop, and was collapsed into one query precisely because it ran a round trip per
  organisation on the path that gates creating one. At the realistic count (a user owns one or two
  workshops) that cost is small; the objection is that it re-lands a known regression.
- **B.** Read it on the platform connection, if class 3 produces one. It is a plan lookup, not
  business data, which is the same argument that puts the retention sweeps there.
- **C.** Denormalise: keep the owner's best plan on the user row. Removes the query, and adds a
  value that can go stale.

**B if class 3 chooses Option A and a platform connection exists; otherwise A**, because one or two
extra round trips on a rarely-hit path is a smaller price than a stale denormalisation of billing
state. Class 3 chose B, so there is no platform connection, so this is A — see the Decision below.

Both queries are one decision. Whichever option is taken for the plan lookup applies to the widget
lookup unchanged — A is a loop over the user's memberships in both cases.

## Decision

Classes 1 and 2 are resolved in code, as described above.

### Class 3: Option B, for all of them

The two options were:

**Option A — a platform connection.** Give the worker process a second `DATABASE_URL` on a role
exempt from the policies. One configuration change; the cron path keeps working unmodified.

*Cost:* the background process has no database-level isolation at all. Every bug in a cron job is
potentially cross-tenant, and the layer that exists to catch that is switched off precisely where
nobody is watching. It also means two connection strings to manage, and a role whose privileges must
not leak into the web process.

**Option B — iterate organisations.** Each sweep lists organisations first (`organizations` carries
no policy, being the tenant root) and declares each in turn.

*Cost:* one query becomes N. At the stated target of 1000+ workshops that is 1000 round trips per
tick per job, on jobs that currently run one query. Some are hourly. It also changes the semantics
of retention sweeps, which are genuinely global operations expressed as one `deleteMany`.

An earlier draft of this ADR proposed a hybrid — B for the jobs doing per-tenant work, A for the
three that are true platform maintenance. **That is not what was chosen. It is B for all of them,
including the retention sweeps**, and the reasoning is worth stating because the hybrid sounds more
reasonable than it is:

- Option A's cost is not a configuration inconvenience. It is an unpoliced database connection
  living permanently in the background process — the layer that exists to catch a cross-tenant bug,
  switched off in the one place where a bug produces no request, no user, and no error anyone sees.
  For a product whose entire tenancy effort has been about making isolation enforceable rather than
  conventional, buying throughput with that is the wrong trade.
- Option B's cost is unmeasured. At 1000 workshops these are 1000 indexed queries on jobs that run
  every few minutes, and the tables already carry the composite indexes for them
  (`scheduled_messages` has `@@index([organizationId, sendAt])`). If it stops being fine, that
  arrives as a slow job with numbers attached — a far better position to revisit from than a guess
  made now with none.
- The hybrid's boundary is not stable. "Touches no business data" was true of
  `cleanup-audit-logs` until you notice the audit log is business data, and true of
  `webhook-deliveries` until you notice the delivery worker loads a workshop's URL and signing
  secret. A rule whose two sides are decided case by case will be decided wrongly eventually.

`src/lib/cron/for-each-organization.ts` implements it. It also buys something the single query never
had: **one workshop's failure no longer ends the tick for everyone else.** A cross-organisation
`findMany` is one statement — a bad row, a constraint violation, a provider timeout, and the
remaining workshops are simply not processed, silently, until someone notices their reminders
stopped. Each workshop is now its own attempt, and a failure is logged against the organisation it
belongs to.

`work` is deliberately not handed a transaction: several of these jobs send email or SMS, and a
transaction must not be held open across someone else's server. Callers open `withTenant` around the
parts that need it and keep the sends outside — the three-phase shape `check:network-in-tx`
enforces.

### `audit_logs`: a policy arm, not an escape

One table needed more than iteration, and the reason had nothing to do with sweeps. `audit_logs` is
the last table whose `organizationId` is nullable, and unlike the other eight that is deliberate.
Some of its rows genuinely have no organisation: a failed login for an email matching no user, a
super-admin acting on the platform, and `account.delete`, written once the user and their
memberships are gone.

The plain tenant policy rejects every one of them — `NULL = anything` is NULL, which a `WITH CHECK`
reads as "no" — and `logAudit` catches its own failures rather than breaking the action that
triggered it. Under RLS the audit trail would have quietly stopped recording exactly the entries an
incident investigation starts from.

**The decision: a second policy arm, gated on `app.platform_scope`, matching only
`organizationId IS NULL`.** The alternative was a super-admin escape, and the difference is the
whole argument: this arm cannot match anything belonging to a workshop, so misusing it exposes the
platform's own rows to a tenant — bad, and bounded. A flag that lifted the policy would expose every
tenant to every tenant. `withPlatformScope` in `src/lib/tenant-db.ts` is the only caller, and it
refuses to open inside a transaction already serving a workshop.

Note also what the budget file had recorded as the reason: "super-admin cross-tenant reads". That
was wrong. There is no cross-tenant read of the audit log anywhere in the codebase — both readers
are org-scoped. The problem was always the writes.

### Class 4: Option A, per the condition already stated above

Class 3 chose B, so no platform connection exists, so the conditional recorded under class 4 —
"B if class 3 chooses Option A and a platform connection exists; otherwise A" — resolves to A. Both
queries now loop with `withTenant` per organisation.

`withPlatformScope` does not help here and is not meant to: `subscriptions` and `dashboard_widgets`
rows carry a non-null `organizationId`, so the platform arm can never match them. That is the bound
working as designed rather than a gap.

The objection to A was that it re-lands a deliberate fix — `getMaxOrganizations` *was* a loop, and
was collapsed into one query precisely to stop running a round trip per organisation on the path
that gates creating one. The loop is back, with a bound better than good intentions: N is the number
of workshops the user owns, and owning one required passing this very check, so N cannot exceed the
maximum the best plan allows.

## Consequences

- **The last blocker on switching `DATABASE_URL` to an unprivileged role is gone.** Every cron job
  declares a tenant, both class-4 queries declare a tenant, and the audit log can write the rows
  that have none.
- No unpoliced connection exists anywhere in the product. That was the point of choosing B, and it
  is worth stating as a property rather than an outcome: if one appears later, it is a new decision
  and should be a new ADR.
- The sweeps are now N round trips per tick. Nothing measures that yet. `forEachOrganization` caps
  at 5000 organisations and logs when it hits the cap, so the failure mode is a visible warning
  rather than a job that quietly takes longer every month.
- Classes 1 and 2 both turned out to have the organisation available and unused, and class 3 turned
  out to need only a list of organisations. The exemption that looked unavoidable at the start of
  this ADR was needed for exactly one thing, on exactly one column, in exactly one table.
- `scripts/check-tenant-scoping.ts` classifies these separately (`capability-token`,
  `several-organizations`, and the documented cross-tenant list), so the counts above are checked
  rather than remembered. `several-organizations` now counts zero; the classifier stays, so the
  shape is caught if it comes back.
- `scripts/generate-rls-policies.ts` refuses to generate when a nullable `organizationId` has no
  recorded decision — either backfill it, or say in `PLATFORM_SCOPED` why its NULL rows are
  intentional. The next table that wants what `audit_logs` got has to argue for it.
- `npm run verify:rls` proves the platform arm against real Postgres in CI: rejected without the
  scope, accepted with it, invisible to a workshop, and unable to see a workshop's rows.

## Revisit if

The sweeps become slow. That is the one thing Option B trades away, and the number is currently
unknown rather than acceptable. If a tick starts taking minutes, the fix is not necessarily Option A
— batching, or a per-organisation queue once the worker process is extracted per ADR-003, both keep
the isolation — but it is the point at which the trade should be made again with data.
