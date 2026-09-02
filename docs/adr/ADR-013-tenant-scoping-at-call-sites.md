# ADR-013: The tenant is declared at call sites, not by a client extension

**Status:** accepted
**Date:** 31 August 2026

## Context

Row-level security policies compare `organizationId` against
`current_setting('app.current_organization')`. Something has to set that value,
and it has to be set inside the transaction that runs the query — see
`src/lib/tenant-db.ts` for why session scope is unsafe under a connection pool.

There are two ways to arrange it, and the choice governs roughly nine hundred
query sites, so it is worth writing down rather than defaulting into.

**Route A — explicit at the call site.** `withTenant(organizationId, tx => …)`
opens the transaction, sets the value, and hands the caller a transaction
client. Every call site that reads tenant-owned data has to be converted.

**Route B — a Prisma client extension.** The documented Prisma pattern for RLS
wraps each operation:

```ts
prisma.$extends({
  query: {
    $allModels: {
      async $allOperations({ args, query }) {
        const [, result] = await prisma.$transaction([
          prisma.$executeRaw`SELECT set_config('app.current_organization', ${orgId}, TRUE)`,
          query(args),
        ])
        return result
      },
    },
  },
})
```

Route B is enormously more attractive on its face: one change to the data layer
instead of nine hundred edits, and correctness by construction rather than by
diligence. `$allOperations` is available in the version of Prisma this project
uses, so it is not blocked on tooling.

## Decision

**Route A.** The tenant is declared explicitly at the call site.

## Why not the extension

Route B is only safe for queries that are not already inside a transaction, and
this codebase has **34 interactive transactions** (`$transaction(async tx => …)`)
plus 9 array-form batches. They are not incidental: they are the invoice
re-totalling, the stock reconciliation, the bulk tax conversions — precisely the
paths where atomicity is the point.

Inside one of those, an extension that wraps every operation in its own
`prisma.$transaction([...])` does one of two things, and both are worse than the
manual work:

- it opens a **separate** transaction on a different connection, so the query no
  longer participates in the enclosing one. The atomicity the surrounding
  `$transaction` exists to provide is silently gone. A failure half way through
  the invoice re-total would leave the lines written and the totals stale, which
  is the exact bug that transaction was added to prevent; or
- it errors, and the request fails.

The first is the dangerous one. Nothing in the extension API lets the hook ask
whether it is already inside a transaction, so it cannot decline to wrap. There
is no version of Route B that is correct for all 43 of these sites.

## Consequences

- Adoption is manual and incremental, feature by feature. That is slower, and it
  is also the only way to switch this on without a flag day: `withTenant` is
  inert until the policies are enabled, so converted and unconverted code can
  coexist for as long as the migration takes.
- **`withTenant` is reentrant**, which is what stops the conversion being viral.
  A nested call reuses the enclosing transaction, so a function can declare the
  tenant it needs without knowing whether its caller already did. Without this,
  converting `createCustomer` would mean threading a client parameter through
  `nextCustomerNumber`, `claimWhatsappMessagesForCustomer` and `getFeatures`,
  and then through whatever those call. A nested call for a *different*
  organisation throws, because under the policy it would otherwise return
  nothing.
- Two gates hold the line while it is partial.
  `src/__tests__/lib/with-tenant-uses-the-transaction.test.ts` fails if a
  converted block reaches for the module-level `db`, which is the mistake the
  pattern invites — `db` is already imported in every one of these files and
  `tx` is the newcomer. `npm run verify:rls` proves the policies themselves
  isolate, against a real Postgres and a real unprivileged connection.
- **Isolation is not enforced until two things are true**: `DATABASE_URL` points
  at a role that is neither superuser nor table owner, and the policies are
  applied. Until then `withTenant` sets a value nothing reads. That is
  deliberate — it is what allows the conversion to land gradually.
- The order matters and is easy to get backwards. Applying the policies before
  the conversion is finished makes every unconverted page return nothing, and a
  read returning nothing is a blank page rather than an error.

## Revisit if

Prisma exposes whether an operation is already running inside a transaction. At
that point the extension could decline to wrap and Route B becomes correct,
which would retire the remaining conversion work.
