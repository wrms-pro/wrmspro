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

## Moving to Amazon EventBridge

To drive scheduled jobs reliably on AWS Amplify (serverless), use **Amazon EventBridge Scheduled Rules with API Destinations**. Conflating `aws scheduler` with API Destination ARNs will fail because Amazon EventBridge Scheduler does not natively accept `arn:aws:events:...:api-destination/...` as a direct target without an Event Bus intermediary.

### Verified Architecture: EventBridge Scheduled Rules + API Destinations

1. **Set `CRON_SECRET` in the Amplify Console** (64-character random string).
2. **Create IAM Invocation Role** (`wrms-events-api-dest-role`):
   - Trust policy: Service principal `events.amazonaws.com`.
   - Permission: `events:InvokeApiDestination` on API Destination ARNs.
3. **Create EventBridge Connection** (stores credentials securely in AWS Secrets Manager):
   ```bash
   aws events create-connection \
     --name wrms-cron-connection \
     --authorization-type API_KEY \
     --auth-parameters '{"ApiKeyAuthParameters":{"ApiKeyName":"Authorization","ApiKeyValue":"Bearer <CRON_SECRET>"}}' \
     --region ap-southeast-2
   ```
4. **Create API Destination per job** (e.g. `check-subscriptions`):
   ```bash
   APP=https://app.wrmspro.com.au
   aws events create-api-destination \
     --name wrms-cron-check-subscriptions \
     --connection-arn "<connection-arn>" \
     --invocation-endpoint "$APP/api/v1/cron/check-subscriptions" \
     --http-method POST \
     --invocation-rate-limit-per-second 10 \
     --region ap-southeast-2
   ```
5. **Create the EventBridge Scheduled Rule**:
   ```bash
   aws events put-rule \
     --name wrms-rule-check-subscriptions \
     --schedule-expression "cron(0 1 * * ? *)" \
     --state ENABLED \
     --region ap-southeast-2
   ```
6. **Attach the API Destination Target to the Rule**:
   ```bash
   ROLE=arn:aws:iam::<account>:role/wrms-events-api-dest-role
   aws events put-targets \
     --rule wrms-rule-check-subscriptions \
     --targets '[{"Id":"1","Arn":"<api-destination-arn>","RoleArn":"'$ROLE'","RetryPolicy":{"MaximumRetryAttempts":2,"MaximumEventAgeInSeconds":300},"DeadLetterConfig":{"Arn":"arn:aws:sqs:ap-southeast-2:<account>:wrms-cron-dlq"}}]' \
     --region ap-southeast-2
   ```
7. Once the rules are firing (verify `cron job ran` lines in CloudWatch Logs), set `WRMS_CRON_MODE=external` in Amplify. This disables in-process timers; the HTTP endpoint handles scheduled execution.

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
