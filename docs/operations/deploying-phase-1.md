# Deploying Phase 1

**Scope:** 25 commits on `phase-1/foundation`, 86 files, ~7,800 insertions.
**Status:** everything here passes `typecheck`, `lint`, `check:tenancy`, `check:deps`, 2,116 tests
and a real `next build` — **on a machine with no database, no Docker, no Redis and no AWS.**

That last clause is the whole reason this document exists. Several changes are correct as far as
they can be checked here and *unverified where it matters*. This is the list of what to prove
before it reaches a workshop, in the order that limits the damage if something is wrong.

---

## 0. Before anything

```bash
npm ci && npx prisma generate
npm run typecheck && npm run lint && npm run check:tenancy && npm run check:deps && npm test
```

All five must be green. `check:tenancy` and `check:deps` are new gates; if either fails on a clean
checkout, stop — they are meant to be green and something has drifted.

**Take a database backup and restore it somewhere.** Not "confirm backups are configured" —
actually restore one. Step 3 is irreversible in practice, and a backup nobody has restored is a
belief, not a control.

---

## 1. Deploy order, and why

The work splits into three groups by risk. Ship them as separate deploys, not one.

| | Group | Reversible? |
|---|---|---|
| **1** | Security, errors, logging, storage, status lifecycle | Yes — code only, revert the deploy |
| **2** | Exact money arithmetic | Yes to revert, but **it writes different values while live** |
| **3** | `Float → Decimal` schema migration | **No.** Backup and window required |

Group 1 first, on its own, and watch it. Group 2 only once group 1 is quiet. Group 3 only once the
audit in §3.1 is clean.

---

## 2. Group 1 — code-only changes

### 2.1 The CSP is report-only. Leave it that way at first.

`Content-Security-Policy-Report-Only` ships by default; `CSP_ENFORCE=true` switches it to
enforcing. **Do not set that on the first deploy.** Enforcing a policy whose inline-script surface
has not been exercised takes the product down, and a CSP failure is silent — a page simply stops
working.

Watch reports through a full cycle that includes **PDF generation, the customer portal, and share
links**, since those are the least-trodden paths. Then enforce.

Known gap: `script-src` still needs `'unsafe-inline'` because the App Router inlines hydration
payloads. Removing it needs per-request nonces threaded through the proxy — a separate change,
validated against a running app. There is a test asserting the gap so it cannot be closed by
accident.

### 2.2 Files: verify uploads and existing files both still work

Storage moved behind a driver. The local driver writes the **same layout** —
`data/uploads/<orgId>/<category>/<filename>` — so no data migration is needed. Check anyway:

- upload a vehicle photo, a logo, a quote attachment
- open a **pre-existing** attachment uploaded before this deploy
- replace a logo, and confirm the old file is deleted rather than orphaned

`STORAGE_DRIVER` must stay unset or `local`. Setting it to `s3` **throws** — there is no S3 driver
yet, and failing loudly beats silently writing to local disk and losing files on the next container
replacement.

### 2.3 Uploads are stricter now

Extensions are derived from magic bytes, not the filename or the browser's `Content-Type`. **SVG
uploads are rejected** on the logo and portal-background routes, which previously accepted them —
that was the stored-XSS vector. Re-uploading an SVG will now fail. That is intended; support should
know to ask for a PNG.

> ⚠️ **Possible visual regression — check this before deploying.**
> An SVG already on disk is now served with `Content-Disposition: attachment` (verified). Whether a
> browser still renders such a response inside `<img src="…">` is **browser-dependent, and I could
> not test it here.** If it does not, any workshop whose logo is an SVG loses it from the portal,
> share pages and invoice PDFs.
>
> **Check first:** `SELECT organizationId, value FROM app_settings WHERE key IN
> ('workshop.logo','portal.backgroundImage') AND value LIKE '%.svg';`
> If that returns nothing, this cannot bite you — deploy freely.
> If it returns rows, load one of those logos in Chrome and Safari before deploying.
>
> If it does break, the options are, in order of preference: convert those few files to PNG (best —
> removes the risky format entirely); or serve `svg` inline and rely on the response's
> `default-src 'none'; sandbox` CSP, which is what actually neuters a directly-navigated SVG — one
> line in `ACTIVE_CONTENT_TYPES` in `src/lib/uploads.ts`. `attachment` was chosen as the stronger
> control because it holds even where the CSP is not honoured.

### 2.4 Status transitions are enforced

`pending → completed` is now rejected. If any integration or script moved statuses directly, it
will start getting `CONFLICT`. Existing rows with unrecognised statuses stay correctable.

### 2.5 Confirm the Dockerfile pin fix

The image installed `prisma@7.6.0` while the project declared `^7.9.1` and CI tested 7.9.1 — a
client generated at 7.8.0 paired with a 7.6.0 runtime. Pins now match CI.

**I could not build the image.** Build it, run it, and confirm migrations still apply and the app
starts before this reaches production.

Still open: that same line installs `pg dotenv tsx sharp` **unpinned**, so the image resolves them
fresh at build time and the shipped tree is not the audited tree. Left alone deliberately — pinning
blind risks the Next.js tracing workaround the line exists for.

`tsx` is worse than unpinned: it is **not declared anywhere**, in neither `dependencies` nor
`devDependencies`, yet three npm scripts reach for it through `npx` — `seed:demo`,
`reconcile:money` and `grant:superadmin`. Each run resolves whatever version the registry serves
that day, and fails outright if the registry is unreachable. Those three do need it: all import
`../src/lib/db`, so they need the path-alias and Prisma resolution bare `node` will not do.

The two schema generators did not need it and now run on `node`, which strips types natively.
That matters because `npm run money:migration -- --check` and `npm run rls:policies -- --check`
are **CI gates**, and a gate that downloads its own runtime can fail for reasons that have
nothing to do with the code it is guarding.

Declaring `tsx` is one line in `package.json` plus a lockfile update. It is not done here for the
same reason the pins above are not: `npm ci` times out on the machine this work was done on, and
`npm install` prunes the Linux-only optional binaries CI needs, so the edit could not be verified.
Do it on a machine that can install, in its own commit.

---

### 2.6 Cloud deployments: provision the super admin yourself

If this deployment runs with `WRMS_MODE=cloud`, the first person to
register is **no longer** promoted to super admin. Previously they were, which
made platform administration a race on a public sign-up form.

Nothing else grants the flag, so a fresh cloud deployment has no administrator
until you make one:

```
npm run grant:superadmin -- --list                    # who has it now
npm run grant:superadmin -- someone@example.com       # grant
npm run grant:superadmin -- someone@example.com --revoke
```

The account must already exist -- have them register first. They then need to
sign out and back in, because the session cache holds the old value for up to
five minutes.

Self-hosted deployments are unaffected: the first user is still promoted.

**Check this before cutting over, not after.** On an existing deployment that
already has a super admin, nothing changes -- the hook only ever fired at
`userCount === 1`. Confirm with `--list` that somebody holds it.

### 2.7 Payment idempotency is advisory until you add the index

Four paths record a provider payment -- the Stripe, PayPal and Vipps webhooks,
and the share-invoice verify route. Each checks `externalId` before inserting,
so a retried delivery does not record the payment twice. That check has never
been enforced by the database.

`@@index([externalId])` ships in this release, so those lookups stop scanning
the whole `payments` table. **It does not close the race.** Check-then-create is
still two statements, and the two most likely concurrent writers are triggered
by a single user action: the customer returning from Stripe Checkout hits the
verify route at almost exactly the moment Stripe delivers the webhook for the
same session.

To close it, run the detection query first:

```sql
SELECT "externalId", COUNT(*), SUM("amount"), array_agg("serviceRecordId")
FROM payments
WHERE "externalId" IS NOT NULL
GROUP BY "externalId"
HAVING COUNT(*) > 1;
```

Every row it returns is a payment already recorded more than once. Two rows with
the same `externalId` and **different amounts** are a different problem from two
identical rows -- read the amounts before deleting anything. Once it returns
nothing, apply `prisma/manual/payment-external-id-unique.sql`.

It is a partial index (`WHERE "externalId" IS NOT NULL`) because manually
entered payments have no external id and there will be many of them, and
`CONCURRENTLY` so it does not lock the table -- which is also why it cannot be a
Prisma migration.

### 2.8 Invoice numbers: unique index not yet applied

`createDraftRecord` issues a number by reading the highest one already used and
adding one, then inserting. Nothing sits between the read and the write, so two
work orders created at the same moment -- or one person and the work board,
which creates a draft when a job is dropped into a bay -- are issued the same
number. Two invoices bearing one number breaks reconciliation against an
accounting system, and a sales invoice number is required to be unique within
the issuing entity in most jurisdictions.

Two halves, one of them shipped:

- **Shipped.** The counter takes the maximum over the trailing digits of every
  invoice number in the organisation, rather than the trailing digits of the
  most recently *created* record. Those are different: `invoiceNumber` is
  editable, so a workshop correcting one invoice upward used to send the
  counter walking back over numbers it had already issued.
  `createDraftRecord` also catches `P2002` and takes the next number.

  Ten paths issued a number and each derived it separately; they now share
  `lib/document-numbers.ts`. Two of them ignored `workshop.invoiceStartNumber`
  entirely, so **a workshop that set numbering to begin at 5000 got 1001 from a
  quote or inspection conversion** -- into numbers it had already used. Quote
  numbers had the same defect in their own two paths. If either has happened
  here, the detection query below finds the collisions.
- **Not shipped.** `prisma/manual/invoice-number-unique.sql` -- the partial
  unique index on `(organizationId, invoiceNumber)` that makes the retry
  reachable. Until it is applied the retry branch is dead code and duplicates
  under concurrency remain possible.

Run the detection query in that file first. Duplicates it finds are historical
and are a bookkeeping question, not a scripting one: deciding which of two
invoices bearing the same number keeps it has an audit trail attached. Do not
renumber automatically.

### 2.9 Tenant columns: backfill before RLS

Nine tables still allow `organizationId` to be NULL -- customers, vehicles,
service_records, quotes, reminders, inventory_parts, app_settings,
custom_field_definitions and audit_logs. They are the oldest entities, and each
still carries the `userId` that owned it before organisations existed.

`prisma/manual/backfill-organization-id.sql` attributes those rows and then
makes the columns NOT NULL, in three stages. Outside `prisma/migrations`
because stage 3 fails if stage 1 left anything behind, and a deploy is the wrong
place to find out that some rows cannot be attributed.

Run **stage 0 first** — it counts the NULLs per table. All zeroes means the data
is already clean and you can go straight to stage 3.

The attribution order matters and is deliberate: derive from a parent record
where one exists (a vehicle from its customer, a job from its vehicle), and fall
back to the owning user only when that user belongs to exactly one organisation.
A multi-org user's orphan is left alone. **Do not attribute an orphan by
guessing** — attaching it to the wrong workshop makes another tenant's data
visible, which is worse than leaving it NULL.

Anything still NULL after stage 1 needs a decision rather than a query. Those
rows are already invisible to the product, since every application query filters
on `organizationId`, so deleting an orphan removes nothing anyone can currently
see. Read it first: an orphaned service_record may still carry an invoice number
and a total.

Stage 3 must ship with the matching `schema.prisma` change (`String?` to
`String` on all nine), or the next `prisma migrate dev` generates a migration
undoing it. A test asserts the script and the schema list the same nine tables.

### 2.10 Two containers are now safe; two caveats remain

Two things that broke at more than one instance are fixed, both using the
database rather than new infrastructure:

**Scheduled jobs.** All twelve cron ticks take a lease in `job_leases` before
running, so one instance runs each job and the rest skip. Without it, two
containers meant two low-stock digests, two SMS, two recurring invoices for the
same period.

**Rate limiting.** Counters live in `rate_limit_counters` instead of a
per-process `Map`. With the Map, each instance counted to the limit separately,
so the effective limit multiplied by the instance count on sign-in, portal
sign-in, SMS request and verify, share-link checkout and the backup heartbeat.

Both fail in the direction that suits them. A job whose lease cannot be taken is
skipped — running it would be the duplication the lease prevents. A rate-limit
check that cannot reach the shared counter falls back to a per-process count —
degraded, but failing closed there would turn a database hiccup into a total
sign-in outage.

**Still not safe at more than one instance:**

- **Uploads on local disk.** Each container has its own `data/uploads`, so a
  file written by one is a 404 from another. Needs the S3 driver (ADR-005).
- **The in-process notification bus.** WebSocket clients connected to instance A
  never see events emitted on instance B. Postgres `LISTEN`/`NOTIFY` would fix
  it without new infrastructure, in the same spirit as the two above, but it has
  not been done.

So: two instances are safe for scheduled work and for throttling, and not yet
for uploads or live updates.

### 2.11 Input validation: sound, with one bound worth knowing about

Every one of the 88 server actions that accepts `unknown` validates it. 84 use
Zod; the other four use purpose-built parsers (`parsePackage` throws on a
malformed template package, `normalizeLayout` rebuilds a dashboard layout from
defaults and accepts only known widget ids, `sanitizeConfig` rejects an invalid
widget). No action casts its input and uses it.

**But 216 of the 257 `z.string()` fields across the feature schemas carry no
`.max()`.** Nothing in the application layer stops a very long name,
description or note going into a Postgres TEXT column.

What bounds it today is `serverActions.bodySizeLimit`, which was unset and
therefore Next's 1mb default — a limit nobody chose and no comment mentioned.
It is now pinned to that same value in `next.config.ts`, so the bound is a
decision rather than an accident, and a future framework default cannot move it
silently. Behaviour is unchanged.

Per-field limits are still worth adding and are deliberately **not** guessed at
here: "how long may a part description be?" is a question for the workshop.
Note that route handlers are a separate path — `proxyClientMaxBodySize` is 2gb,
and the upload routes are bounded individually (see 2.5).

### 2.12 The bulk tax operations are bounded by organisation size

Three settings actions rewrite every matching record in the organisation inside
a single transaction: applying the default tax rate to untaxed records, and the
two inclusive/exclusive price conversions.

The simple one costs a single update per record. The two conversions cost
roughly **(parts + labour + 1) statements per record**, because every line item
is rewritten and the record is re-totalled. The transaction ceiling is 120
seconds, raised from Prisma's 5s default so the limit is a stated decision.

**Nobody has measured where that ceiling lands**, and it is a function of how
big the organisation is rather than a fixed number of records. With production
around 10,000 invoices, a conversion is plausibly tens of thousands of
statements in one transaction, and 120 seconds is not obviously enough.

The failure mode is safe: the transaction rolls back, so a partial rewrite
never commits. But it is a failure — the operator waits two minutes and gets a
timeout, with nothing changed.

Before running either conversion on production:

1. Read the count the settings screen shows first; those come from
   `getInclusiveBackfillCounts` / `getExclusiveBackfillCounts`.
2. **Rehearse on a restored copy of production.** This is the one operation
   whose cost scales with the whole table, and the only way to learn whether
   120 seconds is enough for this data is to run it against this data.
3. If it times out, the work needs batching before it can be used at all, and
   batching means deciding whether a partial conversion may commit — which is
   a product question, not a tuning one.

Each operation now logs its record and quote counts before opening the
transaction, so a timeout leaves evidence of how much was attempted rather than
a bare Prisma error.

### 2.13 Invoice due dates were a day early across the autumn clock change

Six places worked out a due date as
`new Date(invoiceDate.getTime() + dueDays * 86400000)` -- the invoice PDF, the
customer's share page (twice), and three defaults in the work-order editor.

A day is not always 86,400,000 milliseconds. Where clocks go back in autumn one
of them is 25 hours, so fourteen of those from midnight on 18 October land at
23:00 on **31 October**, and the invoice printed a due date of the 31st rather
than 1 November. Every invoice whose payment window crossed the change was
dated a day early, on paperwork the customer pays from.

All six now add calendar days. Nothing needs correcting in the data: the due
date was computed for display each time, not stored -- except where a user
accepted the editor's default and saved it, which is worth a glance if a
workshop has queried a due date this autumn.

The tire-hotel quote path already did this correctly, which is how the two
approaches came to sit side by side in one codebase.

### 2.13 Scheduled report windows, and when reports are sent

**A "last 30 days" report now covers 30 days.**

`last30d` was implemented as `setMonth(getMonth() - 1)`. A month is not thirty
days, and `setMonth` overflows -- on 31 May it asks for 31 April and rolls to
1 May. Measured across the month-ends of one year the window came out at 29,
31 or 32 days and **never 30**, so a scheduled revenue report could show 32
days of trading in a figure read as a month's.

The `*d` ranges now count days and the `*m` ranges count months, clamped. A
workshop comparing this month's emailed report against last month's will see
the totals move, and the new ones are the ones that match the label.

### 2.13 A quarterly report now arrives every three months

**This changes when scheduled reports are sent.**

`calculateNextRunDate` existed five times. Both report-schedule copies advanced
**four** months for `quarterly` while both recurring-invoice copies advanced
three, so a workshop that asked for a quarterly report received one every four
months -- three a year rather than four. It is now three months everywhere.

Any existing quarterly schedule keeps its stored `nextRunDate`; the interval
changes from the following send onward. Nobody needs to do anything, but a
workshop that had learned to expect the report in a particular month will see
it move.

The same five copies advanced months with `setMonth(getMonth() + n)`, which
overflows: asking for 31 February rolls into March. A **monthly recurring
invoice starting on the 29th, 30th or 31st therefore skipped a month** -- eleven
invoices in its first year instead of twelve -- and its date then moved
permanently to the 1st, 2nd or 3rd. Months are now clamped to the last day the
target month has, so 31 January becomes 28 February and 31 March becomes 30
April.

**Worth checking after deploy:** any monthly recurring invoice created on the
29th to 31st has a `nextRunDate` that has already drifted. The drift is in the
stored date, not the code, so it will not correct itself. Look for schedules
whose day-of-month is not the one the workshop intended:

```sql
SELECT id, title, frequency, "nextRunDate", "runCount"
FROM recurring_invoices
WHERE "isActive" AND frequency IN ('monthly', 'quarterly')
ORDER BY "runCount" DESC;
```

One limitation remains, recorded rather than guessed at: once clamped the day
sticks, so 31 January becomes 28 February and then 28 March. Returning to the
31st needs the original day-of-month stored on the schedule, which neither
model has.

### 2.13 Invoices now print bank details that were being dropped

**This changes what customers receive.** Read it before deploying group 1.

`invoice.showBankAccount` and `invoice.showOrgNumber` were read two different
ways. Both invoice PDF builders tested `=== 'true'`, so an unset toggle meant
*hide*. The share page, the invoice view and the settings preview all tested
`!== 'false'`, so the same unset toggle meant *show*.

Neither key is ever written with a default — the settings schema marks them
optional and nothing seeds them — so "unset" is the normal state, not an edge
case. A workshop that entered a bank account and never touched the toggle (and
why would they: the preview already shows the account) had the details on the
web page and missing from the PDF the customer actually pays from.

All surfaces now default to showing them, which is what the other four already
did and what the preview promises. Practical effect on deploy:

- A workshop with a bank account or org number configured, and the toggle never
  set, **starts printing them on invoice PDFs**. This is the fix.
- A workshop that deliberately set either toggle to `false` is unaffected; the
  stored value still wins.
- Nothing is added to an invoice for a workshop that never entered the details,
  because the fields are still empty strings.

If any customer would object to their org number appearing, set the toggle to
`false` for them before deploying rather than after.

### 2.14 Report figures may move by a few cents, and the emailed copy gains units

Every report query existed twice: once as a server action for the screen, once
again in the cron, which has no session and could not call the action. The two
had drifted, in both directions.

What changes on deploy:

- **Revenue.** `totalCollected`, `outstanding`, `totalPartsCost` and `netProfit`
  were accumulated with `+=` on screen and summed exactly in the cron. The
  screen now matches the emailed PDF. Expect movements of cents on long periods.
- **Parts usage.** `totalPartsNetProfit` was a float subtraction on screen and
  exact in the cron; `totalPartsCost` rounded at different points in each, so
  the summary could disagree with the table above it. Now rounded per line, so
  the total is the sum of its own rows.
- **Inventory.** The emailed low-stock table did not select `unit` and so
  arrived without units. It now matches the screen.
- **Customers, job analytics, past due, vehicle history.** Both copies
  accumulated with `+=`; both are now exact. Same direction of change, cents.

None of this touches stored data — these are read-only aggregates recomputed on
every run. A workshop comparing an old emailed PDF against a new one will see
small differences, and the new figure is the correct one.

### 2.15 Storage: what still bypasses the driver

Reads and deletes of stored files now go through the storage driver rather than
straight to the filesystem, so swapping in an S3 driver is a configuration
change rather than an edit to seventeen files. Two places still do not, both
deliberately:

- **`api/protected/backup/export`** enumerates the upload directories to build
  the archive. `StorageDriver` has no list operation, and inventing one to
  serve a single caller is speculative. Whoever writes the S3 driver has to
  decide what a backup means there, and that decision comes with the driver.
- **`api/public/whatsapp-media/[token]`** resolves the claimed path and checks
  it lands inside the claiming organisation's own directory before reading a
  byte. Going through the driver would be *stronger* -- a parsed key carries
  its organisation structurally rather than by string comparison -- but the
  route is a public, signed-link endpoint with no test coverage, and rewriting
  a traversal guard blind is not a refactor. It needs its own change and its
  own test.

Neither blocks anything today; both would need attention before the local
driver is replaced.

## 3. Group 2 and 3 — money

Read this section fully before starting. Nothing here is hard; the order is what matters.

### 3.1 Audit production first — **this gates everything else**

```bash
npm run reconcile:money            # human-readable
npm run reconcile:money -- --json  # keep as an artefact
```

Read-only. Run it against **production** (or a restored copy), *before* deploying group 2. It
reports three different things, and they are not interchangeable:

**DRIFT** — a stored total that no longer matches a recomputation from its own line items, under
today's float rules. This is pre-existing damage, unrelated to the migration. Expect some: a fixed
`retotalServiceRecord` bug meant `discountAmount` was computed and never persisted, so any record
edited after its discount was set has a stored discount disagreeing with its totals.

> **Triage drift before migrating.** Migrating bakes it in permanently, and afterwards there is no
> way to tell a pre-existing wrong total from one the migration caused.

**DIVERGENCE** — where the exact rules would print a different figure at 2 dp. This is the blast
radius. The sweep predicts ~1% of values moving by exactly one cent, always upward. The script
exits non-zero on drift, or on any divergence larger than a cent — either means do not proceed.

**UNSTORED TOTALS** — records with line items but no stored `totalAmount`. These are shown
**two different figures depending on where the customer looks**: the share page falls back to the
total recomputed from the lines, both invoice PDF builders fall back to `cost`. The share page is
also what the checkout route charges against, so the customer can be invoiced one amount on paper
and billed another on screen.

This is not migration damage and does not gate the migration — the count is reported and the exit
code ignores it. It is listed here because the audit is the first opportunity anyone has had to
find out whether such records exist at all. If the count is zero, nothing to do. If it is not,
decide which figure is right before the migration freezes both into decimals: re-saving a record
persists its total, and a backfill from the line items would do the whole set.

The two fallback rules were left as they are deliberately. Making the PDF agree with the share page
changes what customers' paperwork says, which is a product decision, not a refactor.

### 3.2 Deploy group 2 (exact arithmetic, still Float columns)

Records **re-totalled after this deploy** may land one cent higher where the true value sits on a
half-cent. Rounding is half-up, per the product decision. Untouched records are unchanged, so
production will hold a mix until step 3.3 — expected, and why the audit runs first.

Also live from this deploy: quote totals are recomputed server-side instead of trusted from the
browser, and a tax-exempt quote no longer keeps a total that included tax.

### 3.3 The schema migration — **written, not applied**

`prisma/manual/float-to-decimal.sql` holds the 52 `ALTER COLUMN` statements, in one
transaction. Regenerate with `npm run money:migration`; check coverage with
`npm run money:migration -- --check`.

It is **outside** `prisma/migrations` on purpose, so `migrate deploy` cannot pick it up
before the audit has run and a restore has been rehearsed. CI does apply it to the
seeded database and verifies no stored total moved, which proves the SQL is valid
and the column names are real -- not that production is ready for it. It also does not change
`schema.prisma`: doing that flips the generated client from `number` to `Decimal` and
breaks every arithmetic call site at once, which is the large part of this work and needs
a database to verify against.

`Float → Decimal(19,4)` across the 52 pricing columns. **The SQL is written** --
`prisma/manual/float-to-decimal.sql`, generated by `npm run money:migration` -- but it has never
been applied, and `schema.prisma` is deliberately untouched: changing it flips the generated
client to `Decimal` and breaks every arithmetic call site at once. That part needs a database to
verify against. What follows still applies:
rewrites live financial data and I have no database to rehearse it against. Writing it blind would
hand you something nobody has run.

What it needs to be, per ADR-010:

- a single `ALTER COLUMN ... TYPE DECIMAL(19,4) USING ...::numeric(19,4)` per column, one
  transaction, in a maintenance window;
- at ~10k invoices this is seconds, which is why the expand/dual-write pattern the original plan
  called for is unnecessary complexity here;
- re-run `reconcile:money` afterwards and confirm the changed rows match the pre-migration
  prediction **exactly**;
- then delete the float implementations from `src/lib/tax.ts` — they exist only so the differential
  test can keep proving the two agree.

Prisma returns `Decimal` for these columns, so the read sites will need types adjusted. That is why
conversion lives at the data-access boundary: the 47 arithmetic sites are already on `Money`, and
the ~3,270 remaining references pass values through or format them.

#### What rehearsing it on a restored copy found

The SQL applies cleanly -- 52 columns across 17 tables, one transaction, 1.3 s on the seeded set --
and no stored value moves. `93421.62000000002` becomes `93421.6200`, which is the same number
finally represented exactly.

**But applying it alone is not safe, and the reason is not in the SQL.**

`$queryRaw<T>` is typed from the generic the author wrote; Prisma never consults the column. While
these columns are `double precision` those generics are accidentally true. After conversion pg
returns a `Decimal` object and every one of them is a lie `tsc` cannot see. Decimal's `valueOf()`
returns a **string**, so:

| expression | before | after |
|---|---|---|
| `a + b` | `179923.12` | `"93421.6286501.5"` |
| `Number.isFinite(a)` | `true` | `false` |
| `a <= b` (both from the query) | numeric | **lexicographic** |
| `a > 100` (one plain number) | numeric | numeric -- unaffected |
| `Number(a)` | correct | correct |

The decimal-to-decimal comparison is the dangerous one, because it is silent and only sometimes
wrong. `isLow()` in the low-stock cron asks `quantity <= threshold`, and after conversion both
sides are Decimals.

Both directions occur, at roughly equal rates. Measured across stock and reorder values from 0 to
60:

| | rate | example |
|---|---|---|
| genuinely low, **not reported** | 16% | 5 in stock, reorder at 10 — `'5' <= '10'` is false |
| healthy, **falsely reported** | 17% | 10 in stock, reorder at 4 — `'10' <= '4'` is true |

Run against the seeded database after conversion it produced **8 false alarms and 0 missed**, but
only because a single part there is genuinely low. The missed direction is the one that matters:
it is silent, and it happens precisely when a part *is* low and the reorder point has more digits
than the stock — a routine shape, not an exotic one.

Nine raw queries name a converted column. Five declared a `number`; four of those were already safe
because they convert with `Number()` at the boundary, and the fifth was the low-stock cron, now
fixed. `src/__tests__/lib/raw-queries-survive-decimal.test.ts` holds the line, with the four safe
sites listed and the reason each is safe.

> **Order of operations.** Deploy the raw-query fix *before* applying the SQL, not with it. The fix
> is correct against both column types -- `Number()` is the identity on a double -- so it can ship
> early and independently, which removes it from the maintenance window.

#### The schema flip, measured

`schema.prisma` still says `Float`. Flipping the 52 columns to `Decimal @db.Decimal(19, 4)` was
attempted end to end and then reverted, so the number below is measured rather than estimated:

**193 type errors across roughly 40 files.** Far smaller than the ~3,270 references the earlier
estimate feared, because most references pass a value through or format it rather than doing
arithmetic on it.

Two passes have already been landed against that total, and both are behaviour-preserving while
the columns are still `Float`, so they are in `main` rather than waiting for the window:

| pass | effect |
|---|---|
| `moneyFromColumn` at 69 sites, 13 files | 193 → 157 |
| `taxRate: DecimalLike \| number` in the four exact tax functions | included above |

That leaves **157**, and they are not all mechanical. The residue splits roughly into:

- **~35 comparisons** (`decimal > 0`) — each needs deciding whether it is a money question
  (`moneyFromColumn(x).isPositive()`) or a display one (`Number(x) > 0`).
- **~100 assignments and arguments** where a `Decimal` reaches a field or parameter typed
  `number`. Most are DTOs on their way to the UI, where `Number()` is right; the danger is
  applying it by reflex to one that is on its way into arithmetic.
- **20 in `scripts/reconcile-money.ts`, which needs a decision rather than a fix.** The script
  computes each total both ways and reports DIVERGENCE — float versus exact. After the migration
  there is no float path to compare against, so that mode becomes meaningless while DRIFT
  (stored versus recomputed from lines) stays useful. It is a pre-migration instrument, and the
  flip should either retire the divergence check or re-point it at a pre-migration snapshot.

The flip is one focused change, not a background task: it must land in a single commit with the
migration, because a `Decimal` schema against `Float` columns and the reverse are both wrong.

> **Do not leave the local database converted while `schema.prisma` says `Float`.** `prisma
> migrate dev` reads that as drift and offers to reset the database. The rehearsal above restored
> from the pre-migration dump for exactly this reason.

---

### 3.4 Back-dated recurring schedules skip their missed periods

**Decided on 2026-08-30 by Origo One and implemented. Recorded here because it
changes what existing back-dated schedules will do the next time they run.**

Three schedulers repeat on a timer, and they used to give three different
answers when they ran late:

- **Report schedules** advanced from `now`. A missed window was skipped.
- **Scheduled messages** refused to act on anything more than 24 hours late
  (`MAX_LATENESS_MS`, "a day late is no longer the message the workshop meant
  to send"), and cap each run at 200 -- but still advanced one period per tick,
  and that job runs every minute.
- **Recurring invoices** advanced one period per hourly tick with no staleness
  check and no cap, so a schedule long past due raised **one real invoice per
  hour** until it caught up. A contract back-dated to January 2024 produced
  roughly twenty-five numbered, billable invoices over the following day.

All three now skip. A schedule that is behind raises one invoice for the
current period and moves to its next future date; the periods in between are
not billed. The reasoning, the alternatives and what this costs are in
[ADR-012](../adr/ADR-012-recurring-catch-up.md).

**What this means for your data.** Any back-dated schedule already in the
database will *not* raise its missed invoices. If a workshop entered one
expecting to be caught up, that billing has to be raised by hand -- there is no
tooling for it, and building any would put back the risk this removed. So it is
worth looking before the first run rather than after.

The cron still logs a warning when a schedule is more than 45 days behind, now
saying that the missed periods were skipped. Find any that already exist:

```sql
SELECT r.id, r.title, r.frequency, r."nextRunDate", r."runCount",
       NOW()::date - r."nextRunDate"::date AS days_behind
FROM recurring_invoices r
WHERE r."isActive" AND r."nextRunDate" < NOW() - INTERVAL '45 days'
ORDER BY days_behind DESC;
```

Deactivate anything that surfaces before starting the cron on production, and
decide the policy before reactivating it.

## 4. Decisions still owed

These are not engineering blockers; they are choices only Origo One can make.

| Decision | Consequence of leaving it |
|---|---|
| **Roboto font licence** | Identified from the files' own `name` table: Roboto 3.015 under **OFL-1.1** (not Apache-2.0). Embedding in PDFs is permitted; serving the `.ttf` files from `public/fonts/` is redistribution and needs the copyright notice and licence beside them. **Still blocks release** until `OFL.txt` is added — the text has to come from its canonical source, which needed network access this work did not have. |
| **`UNASSIGNED_MEMBER_ACCESS`** | Still `"full"` — a member with no custom role passes every permission check. Flipping it needs a migration assigning everyone an explicit role, plus a decision on what each of the six roles grants. |
| **Rounding confirmation** | Half-up is implemented. Worth confirming with whoever signs the tax return. |
| **Redis** | Rate limiting is a per-process `Map` — ineffective past one instance. Blocks horizontal scaling. |
| **Sentry / S3** | Error tracking and object storage. The interfaces are in place; the drivers are not. |

---

## 5. Rolling back

**Group 1 and 2:** revert the deploy. Group 2 leaves behind records re-totalled with exact
arithmetic; they are *more* correct than what preceded them, and the float code will not
re-corrupt them.

**Group 3:** the column type change is not practically reversible — `Float` cannot represent what
`Decimal` held. Restore from the backup taken in §0. This is the step that needs the window and the
rehearsed restore, and it is why it goes last.

---

## 6. What is genuinely unverified

Stated plainly, because "all tests pass" is not the same as "this works":

- **The image build.** No Docker here. The Prisma pin change is untested in an image.
- ~~**`reconcile:money`.** Never executed.~~ **Executed 31 Aug 2026** against a seeded
  database: 101 service records, 15 quotes, zero drift, zero divergence, `safe to migrate`.
  Not production data, so the production audit in §3.1 still gates the real migration.
- **The real-Postgres CI job.** Written and its YAML validated; runs for the first time on the next PR.
- ~~**Backup and restore.** Never rehearsed.~~ **Rehearsed 31 Aug 2026.** `pg_dump -Fc` →
  fresh database → `pg_restore --exit-on-error`, then every table compared row for row:
  **78 tables, 4,514 rows, identical**. Dump 0.8 s / 335 KB, restore 5.8 s at that size.
  The comparison carries a floor -- the first attempt compared two empty files and reported
  them identical, which is what a broken query looks like from the outside.
- **The CSP against a running app.** Which is exactly why it ships report-only.
- **Whether an existing SVG logo still renders** now that it is served as an attachment (§2.3).
- **Every concurrency fix.** Seven check-then-act sites now put their condition in the statement
  that writes. The tests assert the condition reaches the statement, which is what a mocked client
  can show. Only one is proven end to end -- the CI `database` job fires five concurrent inserts at
  the invoice-number index and asserts one row survives -- and that job has never run.
- **The two bulk tax conversions at production scale** (§2.12). The 120s transaction ceiling has
  never been measured against a real dataset.
- **The raw SQL added for counters.** `nextCustomerNumber`, `highestInvoiceNumber` and
  `highestQuoteNumber` (`lib/document-numbers.ts`) use
  `substring(... )::bigint` against Postgres. Both type-check and neither has been executed; a
  syntax or cast error would surface on the first call, not at build time.
- **The audit entries for platform actions.** `withSuperAdmin` writes them with no organisation.
  The write path is the same `logAudit` every other event uses, but no super-admin action has been
  run against a database here.
