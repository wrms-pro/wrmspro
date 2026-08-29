# ADR-010: Monetary representation

- **Status:** Accepted
- **Date:** 2026-08-27
- **Supersedes:** nothing
- **Related:** ADR-001 (multi-tenancy), ADR-002 (modular boundaries) — both pending

## Context

Every monetary column in the schema is `Float`, and not one is `Decimal`. There are 59 `Float`
columns in all; 52 of them take part in pricing (see the correction below).
That includes `ServiceRecord.{subtotal, taxAmount, totalAmount, discountAmount}`,
`ServicePart.{unitPrice, unitCost, total}`, `ServiceLabor.{rate, total}`, `Payment.amount`,
`InventoryPart.{unitCost, sellPrice}`, and the `Quote` and `RecurringInvoice` mirrors.

All arithmetic is float arithmetic. Nothing is rounded on the way in; values are stored at full
double precision and rounded to 2 dp only at render time by `Intl.NumberFormat`. Every assertion
in the existing `tax.test.ts` uses `toBeCloseTo` rather than `toBe`, which is the symptom.

Measured consequences:

- **Divergence.** Sweeping 3,600 comparisons across realistic subtotals, the twelve tax rates in
  the supported markets, both tax modes and five discount shapes: 38 values (1.06%) print
  differently under exact arithmetic. Every one is exactly one cent, and every one in the same
  direction — float low. Where the true value lands on an exact half-cent (49.95 less a 10%
  discount is exactly 44.955) float lands just below it and rounds down. Today's behaviour is not
  a rounding policy anyone chose; it is round-half-down by accident.
- **Settlement.** A $1,000 job paid in three instalments of 333.33/333.33/333.34 leaves a balance
  of 1.1e-13 rather than 0, so any `outstanding > 0` check keeps the invoice open forever.
- **Reconciliation.** Five parts at 19.99 sum to 99.94999999999999, so a stored subtotal never
  equals the sum of its own lines under `===`.

Two facts shape the decision:

1. **The data is small.** Under ~10k invoices, with a maintenance window available. The data
   migration is seconds of work; it is not the hard part.
2. **The type change is the hard part.** Prisma returns `Decimal` objects for `Decimal` columns,
   not `number`. Changing the columns changes the static type at every read site.

We measured that surface rather than guessing at it:

| | Count |
|---|---|
| References to money fields | **3,319** across **124** files |
| Sites performing *arithmetic* on money | **47** across **18** files |
| `formatCurrency()` calls (display boundary) | **153** |

The correctness-critical surface is therefore **18 files**, not 124. Almost everything else either
passes a value through unchanged or hands it to a formatter.

## Decision

**Three layers, with conversion at the boundaries.**

1. **Storage: `DECIMAL(19,4)`.** Scale 4, not 2 — unit prices are genuinely sub-cent (oil priced
   per millilitre) and four supported currencies are 3 dp (BHD, JOD, KWD, OMR). Nineteen digits
   leaves fifteen for the integer part, far beyond any workshop invoice.

2. **Computation: a `Money` value type** (`src/lib/money.ts`). A `bigint` count of 1/10,000ths of
   a currency unit — exactly the precision of the column. Dependency-free, because this is the
   most correctness-critical module in the system and is reachable from both server and client.
   Rounding is never implicit: every inexact operation takes an explicit `RoundingMode`.

3. **Display: plain `number`, at the very edge only.** `formatCurrency` keeps taking a `number`.
   A value converted to `number` is never used for further arithmetic.

Conversion happens at the **data-access boundary** — the same repository layer ADR-002 introduces
for tenant scoping. Prisma `Decimal` becomes `Money` for the compute paths and `number` for
display DTOs. The two Phase-1 goals converge on one abstraction rather than two.

**Rounding policy: half-up** (ties away from zero), per the product decision. This is the
invoicing convention and what `Intl.NumberFormat` already does at render time. It accepts that
~1% of historical values will display one cent higher than before.

### Totals are stored at currency precision, not at scale 4

Computation carries scale 4; **persisted totals are rounded to 2 dp**, and the total is then
derived from the already-rounded components (`calculateStoredTotalsExact`).

This is not a detail — without it the migration delivers nothing. A tax of exactly 5.005 stored
at scale 4 is still rendered `"5.00"`, because the double nearest 5.005 sits just below it and
`Intl.NumberFormat` rounds down. Keeping the extra digits merely moves the rounding back to the
display layer, which is where the float bug lives. The corrected cent only reaches the customer
if the value is resolved at storage time.

Deriving the total from rounded components also makes the printed invoice add up:
`subtotal - discount + tax == total` holds exactly at 2 dp. Rounding each field independently at
render time can leave the column disagreeing with the total by a cent.

Two decimal places specifically, because `formatCurrency` renders every currency at two
regardless of its real minor unit. Storing at 2 dp matches what is shown. **Follow-up:** proper
support for 3 dp currencies (BHD, JOD, KWD, OMR) and 0 dp ones (JPY, KRW) requires teaching the
formatter about minor units first; the column keeps scale 4 so that change needs no migration.

## Alternatives considered

**Big-bang type change.** Convert all 52 pricing columns and fix every resulting type error in one change.
Rejected: it produces a single unreviewable diff across 124 files touching live financial data,
with no intermediate state that can be shipped or rolled back.

**Expand/contract with 52 shadow columns and dual-write.** The standard zero-downtime pattern.
Rejected as speculative complexity for this data size: it exists to avoid locking large tables,
and with under 10k rows and a maintenance window the in-place `ALTER ... USING value::numeric(19,4)`
completes in seconds. It would also double the schema's money surface for weeks and add a
dual-write invariant to maintain in every write path — more risk than it removes here. *This
reverses the expand/dual-write approach sketched in the Phase 0 plan, which assumed unknown data
volume; the ~10k figure is what makes the simpler path correct.*

**Integer minor units (cents) instead of scale 4.** Rejected: breaks for 3 dp currencies and for
sub-cent unit prices, and forces currency-dependent scaling logic into every calculation.

**A decimal library (`decimal.js`, `big.js`).** Rejected as a dependency on the most critical
path. Prisma already bundles a Decimal implementation, but binding our arithmetic to a
transitively-owned type couples the domain to the ORM. `Money` converts to and from it at the
boundary instead.

**Keep floats, round at every step.** Rejected: it does not remove the error, only relocates it,
and requires every one of the 47 arithmetic sites to remember to round correctly.

## Consequences

**Good**

- Totals, tax and balances become exact; `total - tax` returns the taxable base to the cent.
- Part-paid invoices settle to exactly zero and can close.
- Reconciliation can use equality instead of an epsilon.
- The rounding policy becomes explicit and reviewable rather than emergent.
- The repository boundary earns its keep immediately, serving both tenant scoping and money
  conversion.

**Costs and risks**

- ~1% of historical invoice values will display one cent higher. Accepted deliberately; the
  reconciliation audit reports the exact affected rows before the migration runs.
- 18 files containing real money arithmetic must be reworked to use `Money`. These are the files
  that were already wrong.
- The in-place `ALTER` takes an ACCESS EXCLUSIVE lock and rewrites each table. Fine at this size,
  in a window; it would need revisiting above roughly a million rows.
- Two implementations of the totalling rules live in `src/lib/tax.ts` during the transition. This
  is deliberate and temporary — they sit side by side so they can be diffed, and
  `__tests__/lib/tax-exactness.test.ts` proves they agree at display precision. The float versions
  are deleted once the 18 files are converted.

**Verification**

- `scripts/reconcile-money.ts` — read-only audit, run against staging then production before and
  after. Exits non-zero on pre-existing drift or on any divergence larger than a cent.
- The CI `database` job applies migrations against a real Postgres, asserts
  `migrate diff --exit-code` is empty, seeds, and runs the audit.
- `__tests__/lib/money.test.ts` and `__tests__/lib/tax-exactness.test.ts` — 77 tests covering
  exactness, rounding modes, exact allocation, and the differential sweep.

## Invoice totals were client-supplied

Phase 1 recorded, as a bug found while converting: "Quote totals were entirely
client-supplied and never recomputed server-side." It fixed quotes. It did not
check the record that becomes the invoice, which had the same bug.

`serviceSchema` accepts `subtotal`, `taxAmount`, `discountAmount` and
`totalAmount` from the browser. `createServiceRecord` and `updateServiceRecord`
wrote them exactly as sent -- so a work order's stored total did not have to
agree with the parts and labour beneath it, and the total is what the
share-invoice checkout charges.

`retotalServiceRecord` already existed and was called from precisely one place,
`addPartToServiceRecord`. Both paths now call it before their transaction
closes, matching what `quoteActions` has done since Phase 1.

That drift is the same thing `reconcile:money` reports as DRIFT, and step 1 of
the migration sequence says to triage DRIFT before converting -- because the
`ALTER` would make every disagreeing total permanent. So the two are the same
problem seen from opposite ends: this is one of the ways production data could
have acquired the drift the audit is meant to catch.

`stored-totals-match-lines.test.ts` now fails if any file writes invoice or
quote line items without re-totalling. Four exceptions, each with a reason: the
two backup importers (a restore must write the totals the backup recorded, not
recomputed ones), the inspection-to-job path (creates zero-valued lines, so
lines and totals already agree), and `addTireLine` (a helper whose callers
re-total once after adding every line).

## The shape that hid five of these

The float sites that survived Phase 1 shared a pattern worth naming, because it
reads as converted:

```ts
const laborTotalStored = data.laborItems.reduce(
  (sum, l) => (l.excluded ? sum : sum + l.total),
  0
)
const subStoredMoney = Money.fromNumber(laborTotalStored).add(...)
```

`Money` appears on the next line, so the code looks like it was migrated. It was
not. The error enters at the `reduce`, and `Money.fromNumber` cannot recover
precision that is already gone. Five sites had this shape: the quote PDF, the
public quote view, the quote editor, the recurring-invoice preview (twice), and
the tyre-job dialog.

Two of them sat directly beneath a comment promising the figure matched what the
server would store -- "the live total in the editor matches the one the server
recomputes and stores on save", and "the preview and the resulting invoice
cannot differ by a cent". The float sum is precisely what broke those promises.

`no-float-money-arithmetic.test.ts` now fails on any JS operator applied to a
money-shaped field. Thirteen expressions are allowlisted with reasons: integer
minor units at the Stripe and Vipps boundaries, sort comparators where only the
sign is read, averages and percentages for display, byte counts, and the demo
fixture.

The allowlist is keyed on **the expression, not the file**. A per-file list
would blind the gate to the next float bug in `reportActions.ts` -- the file
where two have already been found -- which is the file it most needs to watch.
Keying on the line means a new expression fails even inside an allowlisted file,
and a reformat fails closed rather than silently widening the exemption.

The sweep went 30 -> 19 -> 10 candidates across three passes, and the ten that
remain are the allowlisted ones.

## The reporting layer exists twice

`lib/cron/report-schedules.ts` reimplements all ten report queries. It has to:
the versions in `reportActions.ts` are server actions wrapped in `withAuth`, and
a cron has no session to give them. So the figures on screen and the figures in
the emailed PDF are produced by different code.

**They had already drifted.** Phase 1 converted `getTaxReport`'s taxable base to
`Money.max(zero, total.subtract(tax))` and left the cron's copy of the same line
as `Math.max(0, r.totalAmount - r.taxAmount)`. Same period, same records, two
different numbers, on a report somebody may file. Both also accumulated with
`+=` across every record in the range -- and one subtraction is a rounding
error, a year of them is a discrepancy.

Twelve months of a taxable base of `100.07 - 16.68` sums to
`1000.6799999999998` rather than `1000.68`.

Now fixed in both: the taxable base, the parts-profitability accumulation, the
per-part cost (`unitCost * quantity` -> `lineTotal`), and every money `+=`.
Accumulation is exact per step rather than collect-then-sum, deliberately -- it
leaves each loop's shape untouched, so the change is one expression per site
instead of a restructure of code with only partial test coverage. `Money.add` is
exact, so per-step and all-at-once agree.

`report-arithmetic-exact.test.ts` now asserts *both* implementations avoid float
subtraction, float `unitCost * quantity`, and money `+=`, so they cannot drift
apart again in the ways they already have.

**The duplication itself is not fixed.** The right answer is to extract the ten
computations into a shared module that the action wraps with auth and the cron
calls directly. That is a real piece of work: ten functions, partial test
coverage, no database here to verify against, and a mistake in it prints wrong
numbers on a tax report. Recorded as the design debt it is, rather than
attempted blind.

## Phase 1's conversion was narrower than it claimed

Phase 1 reported "every production call site of the float `calculateTotals` is
gone". That was true, and it is a narrower claim than "no float money arithmetic
remains". A sweep for JS arithmetic on money-shaped fields found 30 candidates;
after discarding sort comparators, display percentages and counts, several were
real -- and three of them were in files Phase 1 listed as converted. The
conversion had been applied to the totals in those files and not to every
expression in them.

**Fixed, because the value is stored:**

- `recurringInvoiceActions` and `cron/recurring-invoices` computed the parts line
  with `lineTotal()` -- the exact helper -- and the labour line as
  `l.hours * l.rate` on the next line of the same object literal. `2.3 * 95` is
  `218.49999999999997`, and that was written to the database on every automated
  invoice.

**Fixed, because the customer keeps the document:**

- `InvoicePDF` had its subtotals converted and its balance left behind:
  `displayTotal - paymentSummary.totalPaid`, and `totalPaid >= displayTotal` for
  "paid in full". Three instalments of 1.06, 1.06 and 1997.87 settling a 1999.99
  invoice sum to `1999.9899999999998` as floats, so the PDF printed a balance of
  `0.00` on an invoice it simultaneously marked *not* paid in full. Same shape as
  the checkout bug fixed in Phase 1, on a document that goes to the customer.
- The two producers of that figure -- `buildInvoicePdfBuffer` and the
  services PDF route -- summed payments with `reduce((s, p) => s + p.amount)`.

**Recorded, not fixed: 26 remaining candidates**, all in display and reporting
paths -- report aggregates in `reportActions` and `cron/report-schedules`,
excluded-line subtotals in the quote editor and quote PDFs, the recurring-invoice
list preview. These render a value rather than storing one, so a drift shows as a
cent on screen and does not propagate. They are worth converting, and are not
urgent in the way a stored value is.

**Note on duplication.** Four places now express "sum the payments exactly, then
compare to the total": the checkout route, the portal invoice list, the invoice
PDF, and the service-detail summary. That is one business rule in four copies and
wants a shared `settlement()` helper. Not extracted here: three of them are
already correct and have no direct test coverage, and rewriting working money
paths without a database to verify against trades a real risk for a stylistic
one.

## The conversion boundary, and what it costs at the RSC edge

`src/lib/money-prisma.ts` holds the Decimal <-> Money conversion, written and
tested before the schema changes because the obvious version is wrong.

**`decimal.toString()` cannot be used.** decimal.js switches to exponential
notation outside roughly 1e-7 .. 1e21, and `Money.fromString` rejects it:

```
new Decimal('1e21').toString()   // "1e+21"  -> Money.fromString throws
new Decimal('1e-7').toString()   // "1e-7"   -> Money.fromString throws
new Decimal('1e21').toFixed(4)   // "1000000000000000000000.0000"
new Decimal('1e-7').toFixed(4)   // "0.0000"
```

`toFixed(MONEY_SCALE)` always renders plainly, and scale 4 is exactly what
`DECIMAL(19,4)` stores, so for a value read from the database it is lossless.
The tests assert both -- including that the naive path throws -- so the reason
for the indirection cannot be optimised away later by someone who does not know
why it is there.

`moneyFromColumn` also accepts a `number`, so call sites can be converted before
the schema is and keep working on either side of the migration.

### Decimal cannot cross the server/client boundary

Measured, not assumed:

| | |
|---|---|
| `Object.getPrototypeOf(d) === Object.prototype` | `false` -- it is a class instance |
| `structuredClone(d)` | throws `DataCloneError` |
| `JSON.stringify({ amount: d })` | `{"amount":"19.99"}` -- it *does* have `toJSON` |

React Server Components do not serialise with `JSON.stringify`; they reject
class instances. So after step 3, **every money value passed from a server
component to a client component has to be converted before it crosses**, or the
page fails at runtime with "Only plain objects ... can be passed to Client
Components".

This is the part of the migration most likely to be found late, because it does
not fail at compile time. A prop typed `Decimal` on both sides typechecks
perfectly and breaks when the page renders.

The size of it, counted rather than guessed -- 98 `Money.fromNumber` call sites
outside tests:

| Where | Sites | What changes |
|---|---|---|
| Server code | 72 | `Money.fromNumber(row.x)` -> `moneyFromColumn(row.x)`. Mechanical, and it can be done now. |
| Client components | 26 | The server component feeding them must serialise first. Six files: billing-client, invoice-view, quote-view, RecurringInvoicesClient, useQuoteFormState, NewTireJobDialog. |

Serialising to a **string** rather than a number at that boundary keeps the
exactness all the way to the browser; `Money.fromString` on the other side is
then lossless, where `Money.fromNumber` would reintroduce the error this whole
ADR exists to remove.

**Not yet done, and not doable here.** Converting the 72 server sites is safe
and mechanical, but every test in this repo mocks Prisma and returns plain
numbers -- so a conversion bug would pass the suite and fail in production. That
verification needs the real-database harness from step 1.

## Correction: 52 columns, not 59

Phase 0 reported "59 money columns", and this ADR repeated it. 59 is the count of `Float` fields
in the schema, which is a different claim.

Seven of them are physical readings -- `TireMeasurement.treadDepthMm` and `pressureBar`, and the
`minValue`/`maxValue`/`measuredValue` triples on inspection items and templates. A tread depth is
a measurement of the world, not a quantity that has to add up, and a float is the right type for
it. Converting them would be churn with no correctness argument behind it.

That leaves **52**, and they are not all amounts either. The classification is explicit in
`scripts/generate-money-migration.ts`, because the non-obvious cases are where the reasoning
matters:

| Kind | Count | Why it converts |
|---|---|---|
| CURRENCY | 31 | An amount of money. |
| RATE | 5 | A percentage that multiplies an amount. 7.1% is not representable in binary floating point, so the error enters at the multiply however tidy the rate looks. |
| DUAL | 2 | `discountValue` is a percentage *or* an amount depending on `discountType`, so it has to be exact under both readings. |
| QUANTITY | 14 | Hours, litres, part counts. `2.3 hours * 95.00` is money the moment it is multiplied, and a fractional quantity carries the same representation error an amount does. |
| MEASUREMENT | 7 | Stays `Float`. |

Every `Float` column in the schema appears in that list, and the generator refuses to emit SQL
while any is missing -- so a new one cannot be added without someone deciding which kind it is.
`money-migration-coverage.test.ts` enforces the same thing in CI, and additionally that the
checked-in SQL is what the generator produces today.

The 52 ALTERs were cross-checked against all 43 files in `prisma/migrations`: every table and
column name the generator emits exists in the migration history. That catches a wrong `@@map` or
`@map` before it fails in a maintenance window. CI now also applies it to the seeded database in the `database` job and
checks that no stored total changed, so it is no longer unexecuted -- but that
is representative data, not production data. The stage 0 audit still has to run
there first.

## Migration sequence

1. Run the reconciliation audit against production. **Triage any drift before proceeding** —
   migrating would make a stored total that disagrees with its own lines permanent.
2. Back up, and rehearse the restore. *(Not yet done — no database available in the current
   working environment.)*
3. Convert the 18 arithmetic files to `Money`, one aggregate at a time, each with tests.
4. Single migration: `ALTER COLUMN ... TYPE DECIMAL(19,4) USING ...::numeric(19,4)` for the 52
   columns that take part in pricing, in one transaction, in a maintenance window.
   **Written**: `prisma/manual/float-to-decimal.sql`, generated by
   `npm run money:migration`. Deliberately outside `prisma/migrations` so it cannot be applied
   before steps 1 and 2.
5. Re-run the audit. Confirm the changed rows match the pre-migration prediction exactly.
6. Delete the float implementations from `src/lib/tax.ts`.
