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

## Interim: a database lease, so a second instance is safe

The extraction described above has not happened. What has changed is the
specific thing that made a second container unsafe.

Twelve cron jobs run inside the Next.js process. At two instances every one
fires twice -- two low-stock digests to the same workshop, two SMS to the same
customer, two recurring invoices for the same period. That is risk R3, and it
is not a scaling inefficiency; it is duplicate side effects on customer-visible
things.

`withJobLease(name, work, ttl)` takes a named lease in a `job_leases` table
before running a tick, and releases it afterwards. All twelve ticks are wrapped,
and a test fails if a new scheduled job is added without one.

**A lease, not a lock.** A lock needs releasing, and an instance that is
OOM-killed releases nothing. A lease lapses on its own, so the worst case is
that the job waits out the remaining TTL.

**A table, not `pg_advisory_lock`.** An advisory lock lives on a connection, and
Prisma hands out pooled ones, so the release would have to happen on the
connection that took it -- which nothing here can promise.
`pg_advisory_xact_lock` avoids that but holds a transaction open for the length
of the job, and these jobs send email.

**It fails closed.** If the lease table cannot be reached, the tick is skipped
rather than run. Running would mean every instance executing the job whenever
the database hiccups, which is precisely the duplication being prevented.

CI proves the properties that a mocked test cannot: two concurrent acquisitions
yield one holder, an expired lease is reclaimed, and a stale holder's release
does not cut the new holder loose.

### What this is not

Not a work queue. No retry, no backoff, no dead-letter queue, no distribution of
work across instances -- one instance still does all of it while the others skip.
It does not help when a single instance cannot keep up, and it does not survive
the process dying mid-job with work half done.

The known gap: **`ttlMs` must exceed the job's worst-case runtime.** If a job
overruns, its lease expires and another instance may start it while the first is
still working. Nothing here can distinguish a slow holder from a dead one. The
TTLs are set from each job's worst case rather than its average -- 30 minutes for
the demo reset, which spawns a seed process, 20 for report schedules, which
renders PDFs and sends mail -- but they are estimates, not measurements, and
should be revisited once there is production timing data.

That gap is the argument for the worker extraction, not against the lease. The
lease turns "cannot run two containers" into "can", which is what Phase 1 needed.

