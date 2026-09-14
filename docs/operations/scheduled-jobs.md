# Scheduled jobs

The application has thirteen scheduled jobs (`src/lib/cron/jobs.ts` is the
authoritative list). Each is a function that runs one tick and takes a job
lease, so it can be driven by either of two things:

- **In-process timers** — started by `src/instrumentation.ts` on server boot.
  This is the default and was, until September 2026, the only mechanism.
- **HTTP** — `POST /api/v1/cron/<job>` with `Authorization: Bearer $CRON_SECRET`.

## Why the timers are not enough on Amplify

Amplify runs the server as a Lambda. Every container that starts runs
`instrumentation.ts`, so every warm container has its own copy of all thirteen
timers; a container that is frozen between requests fires none of them. The
result is the opposite of a schedule: on a quiet evening the every-minute jobs
(scheduled messages, webhook retries) do not run at all, and on a busy afternoon
four containers try to run them at once. The job lease keeps that from doing
damage, but nothing makes a job run *on time*.

On a self-hosted install (one long-running Node process) the timers are fine.

## Moving to EventBridge Scheduler

1. Set `CRON_SECRET` in the Amplify environment (any long random string).
2. Create one schedule per job. With the AWS CLI, from the table below:

   ```bash
   APP=https://www.wrmspro.com.au
   ROLE=arn:aws:iam::<account>:role/wrms-scheduler   # needs events:InvokeApiDestination

   # Once: a connection carrying the secret, and an API destination per job.
   aws scheduler create-schedule \
     --name wrms-scheduled-messages \
     --schedule-expression "cron(* * * * ? *)" \
     --flexible-time-window Mode=OFF \
     --target "{\"Arn\":\"<api-destination-arn>\",\"RoleArn\":\"$ROLE\",\"Input\":\"{}\"}"
   ```

   Simpler, and what this runbook recommends: one EventBridge **API destination**
   pointing at `$APP/api/v1/cron/*` with a connection whose auth is
   `Authorization: Bearer <CRON_SECRET>`, and a rule per row below whose target
   path parameter is the job name. The console does this in a few clicks; the
   CLI needs `events:CreateConnection`, `events:CreateApiDestination`, then
   `scheduler:CreateSchedule` per job.

3. Once the schedules are firing (check the `cron job ran` lines in CloudWatch),
   set `WRMS_CRON_MODE=external` in Amplify and redeploy. This turns the
   in-process timers off; the HTTP route keeps working regardless.

4. Verify one job by hand:

   ```bash
   curl -X POST -H "Authorization: Bearer $CRON_SECRET" \
     https://www.wrmspro.com.au/api/v1/cron/cleanup-portal-sessions
   # {"ok":true,"job":"cleanup-portal-sessions","durationMs":123}
   ```

## The jobs

| Job | Schedule (UTC) | What it does |
|---|---|---|
| `scheduled-messages` | every minute | sends SMS/WhatsApp messages that are due |
| `webhook-deliveries` | every minute | retries failed webhook deliveries |
| `recurring-invoices` | hourly | raises invoices from recurring templates |
| `report-schedules` | hourly | renders and emails scheduled reports (slowest job; PDFs) |
| `low-stock-alerts` | hourly at :15 | low-stock notifications |
| `reminder-alerts` | hourly at :25 | due service reminders |
| `check-licenses` | daily 00:00 | self-hosted licence revalidation |
| `check-subscriptions` | daily 01:00 | cloud: reconciles subscriptions with Stripe |
| `cleanup-portal-sessions` | daily 02:00 | expires customer portal sessions |
| `cleanup-audit-logs` | daily 03:00 | prunes audit rows past retention |
| `cleanup-webhook-deliveries` | daily 03:30 | prunes old delivery rows |
| `cleanup-status-reports` | daily 04:00 | deletes expired status reports and their videos |
| `demo-reset` | every 3 h | public demo only; a no-op elsewhere |

Schedules are the ones the timers use; keep the two in step if you change one.

## Timeouts

The route waits for the job so the scheduler sees failures. `report-schedules`
can take minutes with many workshops; the route declares `maxDuration = 300`,
and the Amplify compute timeout must be at least that for this path.
