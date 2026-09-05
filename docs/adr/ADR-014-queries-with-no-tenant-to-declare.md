# ADR-014: Queries that have no tenant to declare

**Status:** partially accepted — capability tokens fully resolved; four provider webhooks and twenty
platform sweeps are documented exceptions awaiting a decision from Origo One before
`DATABASE_URL` can point at an unprivileged role. Fixing the classifier that hid them is shipped.
**Date:** 4 September 2026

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

### 3. Platform sweeps — open

Twenty queries across ten cron jobs, and this one has no free answer. A sweep reads across every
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

### 4. One user, several organisations — open, and small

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

**Options, when RLS is switched on:**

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
state.

Both queries are one decision. Whichever option is taken for the plan lookup applies to the widget
lookup unchanged — A is a loop over the user's memberships in both cases.

## Decision

Classes 1 and 2 are resolved in code, as described above.

Class 3 is **not decided here**, because the two options differ in what they cost rather than in
correctness, and the trade is a product and operations judgement:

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

**A hybrid is probably right and should be considered explicitly:** Option B for the jobs that
already loop per organisation and do per-tenant work anyway (licences, reports, scheduled messages,
reminders, recurring invoices), Option A for the three that are true platform maintenance
(`cleanup-audit-logs`, `cleanup-portal-sessions`, `webhook-deliveries` cleanup). That confines the
unpoliced connection to jobs that touch no business data.

## Consequences

- **This blocks the last step of the tenancy work.** ADR-013 notes isolation is inert until
  `DATABASE_URL` points at an unprivileged role. Pointing it there before class 3 is settled stops
  every cron job finding work, silently.
- The order is the same trap ADR-013 describes, one level up: applying the policies before the
  callers are ready produces blank pages; applying them before the *workers* are ready produces
  invoices that never generate and sessions that never expire, with nothing in the logs.
- Classes 1 and 2 both turned out to have the organisation available and unused. That is worth
  noting before assuming class 3 needs an exemption — it did not hold twice.
- `scripts/check-tenant-scoping.ts` already classifies these separately (`capability-token`,
  `several-organizations`, and the documented cross-tenant list), so the counts above are checked
  rather than remembered.
- Class 4 is one query and needs a decision before RLS is enforced, but it does not block the
  conversion work the way class 3 does. It is recorded here so that switching `DATABASE_URL` over
  does not quietly downgrade every paying customer to the free plan's organisation limit.

## Revisit if

The worker process is extracted per ADR-003. A separate process makes Option A cleaner — its
connection string is genuinely separate rather than a second one inside the web app — and would
change the balance toward it.
