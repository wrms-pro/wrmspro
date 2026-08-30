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

## Not verified this way

Not suspected of anything — simply never broken on purpose. Worth doing before
relying on any of them:

`upload-folders-served`, `part-restore-fields`, `arm-feature-hints`,
`manage-settings-needs-a-guard`, `tire-hotel/audit-entries`,
`tire-hotel/backup-coverage`, `tire-hotel/labels`,
`tire-hotel/messageTemplates`, `audit-summaries`, `translation-parity`,
`backup-manifest`, `open-service-statuses`, `work-order-status`.

`labour-time` and `importer-path-safety` are behavioural unit tests rather than
source scans, and are exercised by their own assertions.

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
