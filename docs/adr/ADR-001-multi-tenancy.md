# ADR-001: Multi-tenancy strategy

- **Status:** Accepted (partially implemented — RLS and `NOT NULL` pending a database)
- **Date:** 2026-08-28

## Context

Every workshop is an `Organization`. Isolation is enforced by convention: each query carries
`organizationId`, or sits behind a fetch that already checked it. There is no tenant middleware, no
row-level security, and no type that makes an unscoped query impossible.

Measured rather than assumed, across ~1,100 Prisma calls:

- 69% carry an explicit `organizationId` filter.
- Most of the rest follow **fetch-then-mutate** — load the row filtered by tenant, bail if missing,
  then mutate by id. Correct, but convention-only.
- **6 mutations** had neither, all on internal paths (webhook delivery, cron cleanup), not
  user-supplied-id vectors.

So the isolation was *correct in practice and unprotected in principle*. The 1,101st query is one
forgotten clause away from serving one workshop's invoices to another, and no test would catch it —
**every test in this repo mocks the database**, including the seven in `__tests__/multitenancy/`,
which assert that `organizationId` reaches the `where` clause rather than that anything enforces it.

Two structural weaknesses in the schema make this worse than it looks:

- Nine of the oldest and most important models have a **nullable** `organizationId`: `Customer`,
  `Vehicle`, `ServiceRecord`, `Quote`, `InventoryPart`, `Reminder`, `AppSetting`,
  `CustomFieldDefinition`, `AuditLog`. Legacy single-tenant heritage. The database cannot enforce
  what the application is trying to.
- The money-bearing child tables — `Payment`, `ServicePart`, `ServiceLabor`, `QuotePart`,
  `QuoteLabor` — have no tenant column at all and are reachable only through a parent.

## Decision

**Keep convention-based scoping. Make it enforced rather than hoped for, in three layers.**

1. **A CI gate** (`npm run check:tenancy`, shipped). Fails the build on any query against a
   tenant-owned model with no `organizationId` filter and no enclosing ownership check. It reads
   the model list from `schema.prisma`, so a new tenant-owned model is covered the day it is added.
   Cross-tenant queries are allowed only through a named allowlist carrying a reason.

2. **`NOT NULL` on the nine nullable columns** (pending). Expand → backfill → verify → contract.

3. **Postgres row-level security as a backstop** (pending). Defence in depth, so an application-layer
   bug is a bug and not a breach.

4. **A second gate for foreign keys taken from client input** (shipped). Layers 1 to 3 are all
   about a *query* being scoped. None of them says anything about the *values* written into a
   row, and that is a structural blind spot rather than an oversight: a `customerId` read off a
   request body and stored on a vehicle is never queried cross-tenant. It is pointed at another
   tenant's row, and every later read follows it happily. The invoice resolves its customer
   *through* the vehicle, so that one prints another workshop's customer on your paperwork.

   Six such writes existed. `check:tenancy` could not see any of them, and never will: it reads
   Prisma model calls and this is a value in a `data` object. The rule is that an action writing a
   foreign key from input looks the target up scoped by `organizationId` first, and a test in
   `__tests__/multitenancy/foreign-keys-stay-in-tenant.test.ts` holds the sites to it. RLS (layer
   3) would also catch this once enabled, since the insert would violate the policy — which is
   another argument for finishing it.

The gate distinguishes *how* a query is safe rather than lumping them together, because
`organizationId`, a capability token, and a user-owned row are all safe for different reasons:

```
scoped by organizationId:      740      allowed cross-tenant:  12
scoped by enclosing-org-check: 171      violations:             0
scoped by capability-token:     27
scoped by user-owned:           10
scoped by super-admin:           3
```

## Alternatives considered

**A tenant-scoped repository layer** wrapping Prisma so omitting the filter is a type error. The
original plan's preference, and still the most robust option. Rejected *for now*: it either churns
1,175 call sites at once, or ships unused and becomes speculative complexity. The CI gate delivers
most of the protection at a fraction of the risk, and does not preclude this later.

**Prisma client extensions (`$extends`) injecting `organizationId` into every query.** Elegant and
type-preserving, but it silently rewrites every query in the system — behaviour that is hard to
reason about and harder to test without a database. Rejected as too much magic for the
correctness-critical path.

**Database-per-tenant.** Genuine isolation, but at ~20 workshops growing to 1,000 it multiplies
migrations, connections and operational surface by the tenant count. Rejected as disproportionate.

**RLS alone, without the gate.** RLS protects the database but says nothing at review time; a
developer sees the failure in production rather than in CI. The two are complementary.

## Consequences

**Good.** The convention is now enforced at review time with a stated baseline. The gate cannot
pass vacuously — verified by injecting an unscoped query and confirming it fails, then reverting.
New tenant-owned models are covered automatically.

**Costs.** Fetch-then-mutate still costs a round trip per mutation and carries a small TOCTOU
window; RLS is what closes that. The gate is static analysis and can be fooled by sufficiently
indirect code — it is a guardrail, not a proof. The allowlist needs review discipline, which is why
each entry must carry a reason.

**Known and recorded.** The sign-in page reads *any* organisation's logo setting, so on a
multi-tenant deployment it shows a logo if any tenant has one. It is pre-authentication and knows
no tenant. Allowlisted with that reasoning, and flagged for when sign-in becomes tenant-aware.

## Verification

`npm run check:tenancy` in CI. The seven mocked isolation tests should move onto the real-Postgres
job once a database is available — that is what turns them from asserting intent into asserting
enforcement.

## RLS is a change of connection role, not a change of SQL

Written while generating the policies, because the SQL turned out to be the
smaller half.

Postgres exempts two kinds of connection from row-level security: the table
owner, unless the table also carries `FORCE ROW LEVEL SECURITY`, and any
superuser — and `FORCE` does not change that second one.

The application connects as `torqvoice`, which is `POSTGRES_USER` in
docker-compose. That role owns every table Prisma created **and** is a
superuser. So applying policies today would produce a database that lists them
in `\d+` and bypasses every one of them on every query the application makes.
That is worse than having none, because it looks like protection.

Three things have to be true before RLS means anything here:

1. **The nine nullable `organizationId` columns are NOT NULL.** A policy
   comparing the column to a setting cannot evaluate against NULL, so those rows
   become invisible rather than protected. See
   `prisma/manual/backfill-organization-id.sql`.
2. **A dedicated application role**, neither superuser nor table owner, with
   `DATABASE_URL` pointed at it. Migrations keep running as the owner; the
   application must not.
3. **`SET LOCAL "app.current_organization"` per transaction.** `SET LOCAL`
   rather than `SET`, so a pooled connection cannot carry one tenant's value
   into another tenant's query — which means every read has to run inside a
   transaction. Prisma does not do that for you, and that is the substantial
   piece of work. **UNKNOWN — REQUIRES VERIFICATION** how it interacts with the
   `@prisma/adapter-pg` pool and with PgBouncer in transaction mode.

`prisma/manual/row-level-security.sql` is generated from the schema — 40
policies over the 41 tenant-owned tables. `organization_members` is excluded
deliberately: membership is what establishes which organisation a session may
act for, so a policy keyed on that setting would make it unreadable.

The policies fail closed. `current_setting(..., true)` returns NULL when unset,
`column = NULL` is NULL, and NULL is not true — a connection that forgets the
tenant sees nothing rather than everything.

### It is proven, in CI

The `database` job now creates a non-superuser role, applies the policies, and
checks three things against two workshops it creates for the purpose: a tenant
sees its own row, does not see the other tenant's, and sees nothing at all when
no organisation is set.

That is the first demonstration of tenant isolation at the database level in
this repository. The seven files under `__tests__/multitenancy` assert that
`organizationId` reaches the where clause; none of them can observe whether the
database would honour it if a query forgot. This can.

What it does **not** prove is that the application works under RLS — nothing
sets `SET LOCAL` yet, so pointing the app at the restricted role today would
make it return nothing. Item 3 above is still the open work.

