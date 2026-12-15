# Architectural decision records

Why the system is the way it is. Each record states the context, the decision, what else was
considered, and what it costs — so a decision can be revisited on its merits rather than
re-litigated from scratch.

**Status means what it says.** `Accepted` is implemented and in the code. `Proposed` is analysed
and argued but *not built*. Nothing here describes work that does not exist.

| # | Decision | Status |
|---|---|---|
| [001](ADR-001-multi-tenancy.md) | Multi-tenancy strategy | Accepted — CI gate shipped; RLS and `NOT NULL` pending a database |
| [002](ADR-002-modular-boundaries.md) | Modular boundaries | Accepted — keep `features/`, do not restructure |
| [003](ADR-003-background-jobs.md) | Background job architecture | **Proposed** — not implemented; blocks running >1 instance |
| [005](ADR-005-file-storage.md) | File storage strategy | Accepted — local driver shipped; S3 pending AWS |
| [006](ADR-006-authn-authz.md) | Authentication and authorization | Accepted, with one decision **deferred to Origo One** |
| [010](ADR-010-monetary-representation.md) | Monetary representation | Accepted — arithmetic shipped; schema migration pending a database |
| [011](ADR-011-concurrent-writes.md) | Deciding a write once, under concurrency | Accepted — pattern applied; one supporting index pending a database |
| [012](ADR-012-recurring-catch-up.md) | A missed recurring period is skipped, not back-billed | Accepted — applied to all three schedulers |
| [013](ADR-013-tenant-scoping-at-call-sites.md) | The tenant is declared at call sites, not by a client extension | Accepted — conversion under way, inert until the policies are enabled |
| [014](ADR-014-queries-with-no-tenant-to-declare.md) | Queries that have no tenant to declare | **Partially accepted** — capability tokens resolved; 24 documented exceptions need a decision. Fixing the classifier that hid them found 10 |
| [042](ADR-042-resilient-error-taxonomy-and-idempotency.md) | Resilient error taxonomy, correlation, idempotency & drift safety | Accepted — shipped with additive rollbackable migration |

## Numbers not yet used

Reserved by the Phase 0 plan, for work not yet started. Left as gaps rather than renumbered, so a
reference to "ADR-008" means the same thing in six months.

- **004** Integration architecture — Xero, MYOB, Trade Parts Catalogues. Blocked: none exists in the codebase, and
  API access is unconfirmed.
- **007** Inventory accounting — `StockMovement` is already well designed and was left alone; an
  ADR is worth writing when purchasing and goods receipt are built on top of it.
- **008** Accounting synchronisation — the outbox pattern. Depends on 003.
- **009** AWS deployment architecture — pending an AWS account.

## Decisions that need someone else

Three things are recorded as open because they are not engineering calls. A fourth, what a
back-dated recurring invoice should do, was answered on 2026-08-30 and is now
[012](ADR-012-recurring-catch-up.md):

- **What each of the six roles grants**, before `UNASSIGNED_MEMBER_ACCESS` can be tightened
  ([006](ADR-006-authn-authz.md)).
- **What a booking means** — whether `startDateTime..endDateTime` is a technician's occupancy or a
  job's span — before double-booking can be prevented in the database. See
  `prisma/manual/booking-exclusion-constraints.sql` for the constraint and the evidence (the seed
  books a rebuild across three working days, which reads as a span), and `lib/booking-conflicts.ts`
  for the advisory half. **Neither is in use**: the SQL is not under `prisma/migrations` and the
  library has no callers, so nothing prevents a double booking today.
- ~~**Which Roboto release** the bundled fonts are~~ — settled: the TrueType `name` table in all
  four files gives Roboto 3.015 under OFL-1.1, not Apache-2.0. What remains is shipping the
  licence text beside the fonts served from `public/fonts/`. See
  `docs/legal/third-party-software.md`.
