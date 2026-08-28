# ADR-003: Background job architecture

- **Status:** **Proposed — not implemented.** Analysed during the Phase 0 audit; blocked on
  infrastructure. Recorded now because it is the single largest obstacle to running more than one
  instance, and shipping a second instance without reading this would duplicate customer emails.
- **Date:** 2026-08-28

## Context

`src/instrumentation.ts` starts **twelve `node-cron` jobs inside the Next.js application process**
on boot: licence checks, subscription sync, recurring invoices, portal-session cleanup, audit-log
retention, report schedules, webhook delivery, low-stock alerts, due reminders, scheduled messages,
webhook cleanup, demo reset.

There is no queue, no distributed lock, no leader election, no retry/backoff framework and no
dead-letter handling. Webhook delivery has bespoke retry; nothing else does.

With one container this works. The consequences appear only on the second:

- **Every instance runs every job.** N instances means N× execution — duplicate customer emails,
  duplicate SMS, duplicate recurring invoices. None of it is idempotent, and nothing downstream
  would notice.
- **Scheduled work dies with the web process.** A crash or a rolling deploy silently stops
  reminders and invoicing until something restarts.
- **Jobs compete with requests** for the same event loop and the same 10-connection Prisma pool.

This is a hard blocker for horizontal scaling, which is a stated requirement (20 workshops now,
1,000 later). It also interacts with two other single-instance assumptions: rate limiting is a
per-process `Map`, and the realtime `notification-bus` is per-process.

## Decision (proposed)

**Extract a worker process from the web process. Same repository, same image, different entrypoint.**

1. **A `worker` entrypoint** that runs the schedulers; the web process stops running them entirely.
   Same image, so no second build or deploy pipeline.
2. **A durable job queue in Postgres**, not Redis. The database is already there, already backed up,
   and already transactional — which lets a job be enqueued in the *same transaction* as the work
   that caused it (the transactional-outbox pattern ADR-008 will need for Xero/MYOB). Redis would be
   a second store to run, back up and reason about, for a job volume this does not need.
3. **Every job carries an idempotency key**, so a retry cannot double-send. This matters more than
   the queue: retrying a financial or messaging operation without one is how duplicates happen.
4. **Retry with exponential backoff, a failure state, and a dead-letter table** that is visible in
   the admin UI rather than only in logs.
5. **`SELECT ... FOR UPDATE SKIP LOCKED`** for claiming work, which gives safe concurrent workers
   without a lock service.

## Alternatives considered

**Leave it, and run one instance forever.** Honest for a self-hosted single-workshop install, and
what the upstream project targets. Rejected here: it forfeits the scaling requirement outright.

**A distributed lock so only one instance runs the schedulers.** Small change, fixes duplication.
Rejected as a half-measure: jobs still compete with requests for the event loop and the connection
pool, still die with the web process, and still have no retry, backoff or dead-lettering. It solves
the symptom that is easiest to see.

**Redis-backed queue (BullMQ).** Mature and well-trodden. Rejected for now on operational cost:
Redis is needed anyway for rate limiting, but a queue in Postgres keeps jobs transactional with the
data that produced them, which the outbox pattern requires. Worth revisiting if job volume ever
justifies it.

**Managed queue (SQS, EventBridge).** Fits the AWS target, but couples the schedulers to a cloud
service and makes local development need emulation. Reconsider at the point AWS is real.

## Consequences

**Good.** Horizontal scaling becomes possible. Scheduled work survives a web deploy. Retries,
failures and dead letters become observable. The outbox pattern for accounting integrations follows
naturally from the same table.

**Costs.** A second process to deploy and monitor. Jobs must be made idempotent, which is real work
per job, not a framework switch. A Postgres queue needs its own housekeeping (claiming, visibility
timeouts, cleanup) that a managed queue provides.

**Until this is done:** run exactly one application instance. Two will duplicate every scheduled
side effect, and the first symptom will be a customer receiving the same invoice twice.
