# WRMS Pro — Operations & Reliability Runbook

This runbook documents operational procedures, cron jobs, webhook handlers, monitoring, deployment, and emergency rollback procedures for WRMS Pro.

---

## 1. Scheduled Background Jobs & Cron (`src/lib/cron/`)
- **Execution Endpoint**: `/api/v1/cron/[job]`
- **Authentication**: Requires header `Authorization: Bearer <CRON_SECRET>`.
- **Concurrency & Leases**: Each job must acquire a database lease in `job_leases` table using optimistic locking to prevent concurrent runs across multiple instances.

### Core Cron Jobs:
1. **`check-subscriptions` (Trial & Billing Sweep)**:
   - Evaluates active subscriptions and local trials (`stripeSubscriptionId === null`).
   - If `now >= currentPeriodEnd` on a local onboarding trial, executes `expireLocalTrial(subId, organizationId)`:
     - Updates subscription status to `incomplete_expired`.
     - Updates `license.plan` to `'free'`.
   - Frequency: Every hour.
2. **`send-scheduled-messages`**:
   - Sweeps `scheduled_messages` where `sendAt <= NOW()` and `status = 'pending'`.
   - Dispatches via SMS (Telnyx/Twilio) or WhatsApp.
   - Frequency: Every 5 minutes.
3. **`service-reminders`**:
   - Scans customer vehicles due for scheduled maintenance (based on odometer or date).
   - Frequency: Daily at 08:00 AEST.
4. **`cleanup-status-reports`**:
   - Purges transient vehicle status inspection draft snapshots older than 30 days.

---

## 2. Stripe Webhook Processing (`/api/webhooks/subscription`)
- **Security**: Verifies raw payload signature against `STRIPE_WEBHOOK_SECRET` using `stripe.webhooks.constructEvent`.
- **Handled Events**:
  - `checkout.session.completed`: Sets organization subscription status to `active` or `trialing`, maps Stripe customer ID.
  - `customer.subscription.created` & `customer.subscription.updated`: Reconciles plan tier (`resolveLicensePlan`), billing intervals, extra users, and grace periods.
  - `customer.subscription.deleted`: Sets organization subscription to `canceled`, demoting license to `free`.
  - `invoice.payment_succeeded`: Immediately synchronizes period renewal and validates license state.
  - `invoice.payment_failed`: Marks status as `past_due` without destroying historical records.
- **Idempotency**: Events record `stripeEventId` in `webhook_events` table before processing. Duplicate deliveries return HTTP 200 immediately.

---

## 3. Email Infrastructure & SES (`src/lib/email/`)
- **Primary Delivery**: AWS SES in `ap-southeast-2` (Sydney) via `@aws-sdk/client-ses`.
- **Fallback / SMTP**: `SMTP_HOST=email-smtp.ap-southeast-2.amazonaws.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`.
- **Sender Address**: `noreply@wrmspro.com.au` (Verified domain in Route 53 with SPF, DKIM, and DMARC).

---

## 4. Database Backup & Disaster Recovery
- **Automated RDS Backups**: Daily automated snapshots retained for 7 days in `ap-southeast-2`.
- **Point-in-Time Recovery (PITR)**: Available with 5-minute RPO via RDS transaction logs.
- **Manual Snapshot Procedure**:
  ```bash
  aws rds create-db-snapshot \
    --db-instance-identifier wrms-pro-db-sydney-v2 \
    --db-snapshot-identifier wrms-manual-snapshot-$(date +%Y%m%d%H%M) \
    --region ap-southeast-2
  ```

---

## 5. Deployment & Release Procedure
- **Hosting**: AWS Amplify Web Compute (`wrmspro-sydney` / `d52y314qk6bhe`).
- **Production Branch**: `main`.
- **Build Sequence (in `amplify.yml`)**:
  1. `npm install --legacy-peer-deps --no-audit`
  2. `npx prisma generate`
  3. `npx prisma migrate deploy`
  4. `npm run build`
- **Post-Deploy Smoke Test**:
  - Check `/api/health` returns `{"status":"ok"}`.
  - Verify `/use-cases` returns HTTP 200.
  - Verify `/auth/sign-in` and `/pricing` render without error.

---

## 6. Rollback Procedure
If a production defect is detected post-deployment:
1. **Amplify Redeploy**:
   - In AWS Amplify console, redeploy previous successful Job ID `21` (commit `fa84a3c`).
2. **Git Rollback**:
   - Revert release commit on `main`:
     ```bash
     git revert -m 1 <release-merge-commit>
     git push origin main
     ```
3. **Database Reversal**:
   - Because all migrations are strictly additive, rolling back code will not cause database query failures.
