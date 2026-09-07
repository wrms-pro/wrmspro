# ADR-011: Deciding a write once, under concurrency

**Status:** Accepted — the pattern is applied at every site found; one supporting index is written
and not yet applied.

## Context

A sweep for *check-then-act* — read a row, branch on its state, then write that state — found the
shape in seven places. Nothing sits between the read and the write, so two concurrent callers both
pass the check:

| Where | What two callers got |
|---|---|
| Portal magic link | Two sessions from one single-use link |
| Portal SMS code | Two sessions from one single-use code |
| Service request → work order | Two work orders, two invoice numbers, from one request |
| Invoice and quote numbering | Two documents bearing the same number |
| Tire hotel: check in, check out, write off, relocate | Two movements in the billing history |
| Onboarding | Not a race — an organisation with no owner if the second insert failed |
| Team invitation | Nothing: `@@unique([userId, organizationId])` already decided it |

None of these needed a distributed lock or a queue. Two of them were already inside a
`$transaction` and still wrong, which is the part worth writing down: under `READ COMMITTED` — the
Postgres default, and what Prisma uses — a transaction does not stop two readers seeing the same
row state. It only makes the writes atomic once they happen.

## Decision

**Move the condition into the statement that writes.** The database decides, once, under a row
lock.

Three forms, in order of preference:

1. **A unique constraint**, where one can express the rule. Nothing beats the database refusing.
   `acceptInvitation` needed no change because `@@unique([userId, organizationId])` was already
   there, and the losing transaction fails cleanly.

2. **A conditional update** — put the expected prior state in the `WHERE`:

   ```ts
   const claimed = await db.customerMagicLink.updateMany({
     where: { id: link.id, usedAt: null },
     data: { usedAt: new Date() },
   })
   if (claimed.count === 0) return alreadyUsed()
   ```

   `UPDATE` takes a row lock and re-evaluates its condition *after* acquiring it, so exactly one
   caller matches. Prisma also accepts extra non-unique filters on `update`, which is how the tire
   hotel transitions carry `status: 'stored'` into a `where` keyed by `id`.

3. **Claim, then compensate**, where the work cannot join a transaction. The service request is
   claimed first, and released if the work order then fails to build.

## Why invoice numbering is deliberately not in a transaction

`createDraftRecord` reads the highest number issued, adds one, and inserts. The obvious fix is a
transaction around read-and-insert. It does not work.

(Ten paths did this, not one. They now share `lib/document-numbers.ts`; the reasoning below is
about all of them.)

A duplicate number raises `P2002`, and **in Postgres a constraint violation aborts the whole
transaction** — every subsequent statement fails with `25P02` until rollback. A retry inside that
transaction cannot run. Doing it properly would need `SAVEPOINT` per attempt.

So the retry lives outside a transaction, catching `P2002` and taking the next number. That is
correct and simple, and it costs one thing worth stating plainly: **it does nothing until
`prisma/manual/invoice-number-unique.sql` is applied.** Until then `service_records` has no unique
constraint on `(organizationId, invoiceNumber)`, the retry branch is unreachable, and duplicates
under concurrency remain possible.

## Alternatives considered

- **`SELECT ... FOR UPDATE`.** Correct, and Prisma cannot express it without raw SQL. A conditional
  update takes the same lock and reads as ordinary code.
- **`SERIALIZABLE` isolation.** Would fix every case at once, and pushes serialisation failures
  onto every caller, which the application would have to retry everywhere. Too broad a change for
  seven sites.
- **A Postgres sequence for invoice numbers.** Genuinely better: gapless-enough, no retry. Rejected
  for now because numbers are per organisation with a configurable start and an editable value, so
  it needs one sequence per tenant and a migration for existing data. Worth revisiting.
- **Advisory locks.** Already used for cron leases, where the resource is a job name. Here the
  resource is a row, and a row already has a lock.

## Consequences

- The loser of a race gets an error rather than silent duplication. For the tire hotel that error
  is Prisma's `P2025`, rendered as "That record no longer exists", which is a poor description of
  "someone else checked it out first". Correct data with an unhelpful message beat duplicated
  movements with none; a better message means catching `P2025` at four sites for a rare path.
- Claim-then-compensate has a residue: if the process dies between the claim and the release, a
  service request stays `converted` with no work order. That is visible and fixable by hand, and
  strictly better than two invoices.
- None of this is proven against a real database. The tests assert the condition reaches the
  statement, which is what can be asserted with a mocked client. The CI `database` job fires five
  concurrent inserts at the invoice-number index and asserts one row survives — the only one of
  these verified end to end, and that job has never run because it needs a PR.

## Verification

- `__tests__/api/portal-login-single-use.test.ts`
- `__tests__/features/customers/request-conversion-claimed-once.test.ts`
- `__tests__/features/tire-hotel/status-transitions-decide-once.test.ts` — includes a source check
  that every `tireSet` transition carries its prior status, since that is one clause easy to drop
  while editing around it
- `__tests__/features/onboarding/org-creation-atomic.test.ts`
- CI `database` job: "The invoice number index actually holds under concurrency"

Each was checked by removing the guard and confirming the test fails.
