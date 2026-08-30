# Verifying the gates

A gate that cannot fail reads as assurance while providing none. Four in this
repository were exactly that, and each was found the same way: by breaking the
thing it was supposed to notice and watching it pass.

This records which have been checked that way and which have not, so nobody has
to guess.

## The method

Break the property, run only that gate, confirm it fails, restore.

```bash
# example: does the tenancy gate notice an unscoped query?
#   1. add a db.customer.findFirst({ where: { id } }) somewhere in src/features
#   2. npm run check:tenancy      -> must report a violation
#   3. remove it
```

Reading a gate is not verification. Every one of the four holes below survived
being read:

| Gate | What it looked like | What it did |
|---|---|---|
| `unpermissioned-actions` | checks each action declares permissions | matched its own explanatory comment, so a deleted guard passed |
| `structured-logging` | greps for `console.` | a `\b` had become a literal backspace; reported zero against two |
| `upload-size-checked-first` | asserts the size check precedes the read | searched the whole module and found the *declaration* of `checkUploadSize`, passing with the statements reversed |
| `audit-actions` platform exemption | exempts actions that reach no dashboard | checked the *folder* an action came from, not whether it was logged without an organisation |

The last two were written during this work and caught the same day, which is
the argument for doing this at the time rather than later.

## Verified by mutation

Each was made to fail, then restored.

**Money**
- `money-migration-coverage` — removed a column from the classification
- `stored-totals-match-lines` — stopped a write path re-totalling
- `tax-function-choice` — used the float totaller in production code
- `payment-idempotency` — made the Stripe webhook stop checking `externalId`
- `no-float-money-arithmetic` — planted indexed access and compound assignment
- `report-arithmetic-exact` — float accumulator, a copy growing back, a missing query
- `invoice-numbering` — derived a number from the newest record

**Tenancy and access**
- `check:tenancy` — an unscoped query, and a comment-only `organizationId` mention
- `check:queries` — an unbounded read, and an allowlist entry that outlived it
- `tenant-column-backfill` — dropped a nullable table from the enforcement
- `permission-vocabulary` — made a required permission ungrantable
- `foreign-keys-stay-in-tenant` — removed an ownership check
- `unpermissioned-actions`, `rls-policy-coverage`

**Operations**
- `cron-jobs-leased` — a job without a lease
- `public-routes-are-rate-limited` — removed a limit
- `demo-mode-blocks-the-right-actions`, `demo-guard-coverage` — removed a guard
- `workflow-references-resolve` — a renamed npm script, an unwired SQL file
- `bundled-font-licence` — patched the version string in a font binary
- `tire-hotel/status-transitions-decide-once` — dropped a status from a `WHERE`
- `check:deps`, `failure-assertions-say-why`, `audit-actions`

**The rest, checked in a second pass**
- `work-order-status` — allowed pending straight to completed
- `open-service-statuses` — dropped a status from the constant
- `upload-folders-served` — uploaded into a category the file route cannot serve
- `part-restore-fields` — dropped a column from the restore
- `backup-manifest` — removed Customer from the backup plan
- `tire-hotel/backup-coverage` — removed the measurement restore
- `tire-hotel/audit-entries` — left an audit block without an `entity`
- `tire-hotel/messageTemplates` — removed a subject from one locale
- `manage-settings-needs-a-guard` — removed the role check from `deleteRole`
- `audit-summaries` — emitted a summary key with no translation
- `translation-parity` — added a key to English only

Every one fires.

## Aim the mutation at what the gate actually checks

Seven plants in that pass looked like gate failures and were not. Each was a
mutation the gate had no reason to notice:

- the payment gate ignores importers; it watches four named payment routes
- `tire-hotel/audit-entries` never looks at action *names* — it checks that each
  block has an `entity` and no `(s)`
- `tire-hotel/backup-coverage` reads the import route, not `backup/manifest.ts`
- `deleteRole` carries two guard patterns, so renaming one left the other
  matching and the guard genuinely still present
- `backfill-organization-id.sql` writes `ALTER TABLE customers` unquoted, so a
  replacement of the quoted form changed nothing

**Read what a gate covers before breaking something.** A plant that misses is
indistinguishable from a gate that does not work, and the natural conclusion —
"this gate is broken" — is the wrong one.

`labour-time`, `importer-path-safety`, `arm-feature-hints` and
`tire-hotel/labels` are behavioural unit tests of pure functions rather than
source scans; their own assertions exercise them.

## What a source-scanning gate cannot promise

Most of these match text. Two limits follow, and both have bitten:

- **A name list is a floor, not a proof.** `demo-guard-coverage` matches the
  names of outbound helpers, and missed two actions that reached email through
  something else. Any new indirection will be missed until it is added.
- **A gate that greps raw source searches its own explanation.** Which way that
  fails depends on the assertion: "must be absent" fails noisily and someone
  looks; "must be present" passes silently and the gate is decorative from then
  on. The four PRESENT-direction gates strip comments first, using
  `scripts/strip-comments.ts`.

Every gate should also carry a vacuity guard — an assertion that the sweep
found something to check. Without one, a renamed directory reports a clean
sweep.

## Accessibility: what is checked, and what is not

Two gates cover a slice of it: `a11y/icon-buttons-have-names` and
`a11y/overlays-close-on-escape`. Both were verified by mutation.

Left open deliberately, because each needs someone who can see the interface
rather than a pattern:

- **Eight unlabelled checkboxes.** Three "select all" headers, which want a
  `selectAll` key somewhere sensible -- the three that exist live in
  `settings.data`, `settings.reportSchedule` and `share.quoteRequest`, and
  borrowing one of those into the customers list would be a translation lying
  about where it belongs. And five whose visible label is adjacent text rather
  than a `<label>`: in `data-settings`, `team-settings`, `CustomFieldsForm`,
  `QuoteRequestDialog` and `VehicleForm`. The six per-row checkboxes are done,
  labelled with the row's own subject.
- **Focus is not trapped** in the hand-rolled lightboxes. Tabbing moves behind
  the overlay. Escape now closes them, which was the blocking problem; a trap
  is the next step and belongs with a decision about whether those should be
  Radix dialogs instead.
- **Contrast, heading order and focus-visible styling** are not checked at all.
  They need a real audit against a rendered page, which Phase 8 schedules.

A first sweep reported 165 unlabelled form controls. That number was wrong:
all 73 `<Select>` roots take their name from `SelectValue placeholder`, and the
switches sit inside `<label>` elements. The real figure was 14, of which 6 were
mechanical. Worth stating because the crude number is the one that looks
alarming in a report.
