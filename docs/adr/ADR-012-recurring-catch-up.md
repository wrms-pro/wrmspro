# ADR-012: A missed recurring period is skipped, not back-billed

**Status:** Accepted — applied to all three schedulers, decided by Origo One on 2026-08-30.

## Context

Three things in this system repeat on a schedule: recurring invoices, report schedules and
scheduled messages. All three ask the same question when they run late — *what about the periods
that were missed?* — and until now all three answered it differently, none of them deliberately.

Nothing prevents a schedule starting in the past. The start date is a plain date input with no
minimum and the schema asks only for a non-empty string, so a workshop entering a contract signed
last year gets a schedule due a year ago.

| Scheduler | Tick | What it did when behind |
|---|---|---|
| Report schedules | hourly | Advanced from `now`. Missed windows skipped. |
| Recurring invoices | hourly | Advanced one period per tick. **Raised every missed invoice, an hour apart.** |
| Scheduled messages | **every minute** | Advanced one period per tick, but refused to send anything more than a day late. |

The recurring-invoice column is the one that reaches a customer. A contract back-dated two years
raised roughly twenty-four real invoices a day until the counter reached today.

The scheduled-message column was already safe — a staleness guard stops a message going out late,
on the grounds that a week-old reminder is no longer the message the workshop meant to send. What
remained there was churn: one tick per missed period, sixty times an hour, so a message back-dated
a year spent about six hours walking its own schedule forward.

## Decision

**Skip the missed periods. Raise one invoice for the current period and move to the next future
date.**

This was Origo One's call, not an engineering one — a back-dated contract arguably does owe each
period, and the alternative was defensible. What settled it is that the failure mode is
asymmetric. Skipping a period a customer owed is a conversation. Sending a customer twenty-four
invoices in a day is an incident, and the workshop finds out from the customer.

The arithmetic advances from the schedule's own `nextRunDate` rather than from `now`, which is the
part worth stating: restarting from the moment the job happened to run would walk a monthly
invoice dated the 1st forward by the cron's lateness every single period. Advancing from the
stored date keeps the anchor.

One helper, `nextRunSkippingMissed`, is used by all three. They now agree.

### A schedule that has already ended bills nothing

Skipping made a second defect visible. `endDate` was read only *after* an
invoice had been created, to decide whether to deactivate the schedule -- so a
contract entered with both its dates in the past, which is what a workshop does
when recording an agreement that ran through last year, was immediately due and
raised a real invoice dated today before noticing it had finished. Under the
old one-period-per-tick behaviour it raised one per hour for the whole term.

Since missed periods are now skipped, the invoice a late run raises is the one
for the period containing `now`, and a schedule whose term ended has no such
period. It deactivates without billing.

The first version of this guard compared `nextRunDate` against `endDate` and
did nothing at all for the case its own comment described -- a contract entered
wholly in the past sits at the *start* of its term, comfortably inside it. What
has passed is the term, not the schedule's position within it. The test written
to demonstrate the fix is what showed it did not work.

## Alternatives considered

**Raise every missed invoice, with batching and a per-tick cap.** Honest to the contract, and the
cap would have stopped the flood. Rejected because the cap only spreads the invoices out — the
customer still receives all twenty-four, just over a longer window — and because it makes a typo
in a date field expensive to undo.

**Refuse back-dated start dates.** Prevents the situation rather than handling it. Rejected on its
own, because it does nothing for schedules already in the database and because back-dating is a
legitimate thing to want when entering a contract signed last month. Still worth adding as a
warning on the form; not done here.

**Leave it and log.** What the previous commit did, as a holding position while the decision was
open. Not a resting place: the log told an operator what was about to happen to a customer, not
much sooner than the customer would.

## Consequences

- A schedule entered with a past start date raises exactly one invoice, then bills normally. The
  periods between the start date and today are not billed and there is no record that they were
  considered, beyond a warning in the log when a schedule was more than 45 days behind.
- **Recovering deliberately missed billing is manual.** If a workshop genuinely wanted those
  invoices, they must be raised by hand. No tooling exists for it, and building any would
  reintroduce the risk this decision removes.
- An outage lasting longer than one billing period silently skips it. For a monthly invoice that
  means the platform must not be down for a month, which is not a demanding bar; for a daily
  schedule it means a day-long outage costs a day's billing. Worth revisiting if daily recurring
  invoices turn out to be common.
- The three schedulers now share one rule, so the next person to read one of them learns something
  true about the other two.

## Verification

`src/__tests__/lib/recurrence.test.ts` covers the helper: that it skips forward to a future date
in one step, that it keeps the day of the month, that it agrees with single-period advance when
nothing was missed, and that a frequency which never repeats cannot spin the loop. Each was
checked by planting the old behaviour and confirming the tests fail.

`src/__tests__/features/scheduled-message-recurrence.test.ts` covers `nextSendAt`, which had no
tests at all despite deciding whether a customer is messaged.

`termHasEnded` is covered in the same file, including the case the first
version of it missed.

What is **not** covered by a test is the cron loop itself -- the guard is
exercised through the predicate, not through `processRecurringInvoices`, whose
body is inside a `CronJob` callback and not exported. Extracting it would make
the loop testable and is worth doing; it was not done here because it is a
restructure of a billing path and did not belong in the same change.
