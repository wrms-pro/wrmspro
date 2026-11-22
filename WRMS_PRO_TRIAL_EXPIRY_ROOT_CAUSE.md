# WRMS PRO — TRIAL EXPIRY & ACCESS ENFORCEMENT ROOT CAUSE ANALYSIS

**Document Reference:** `WRMS_PRO_TRIAL_EXPIRY_ROOT_CAUSE.md`  
**Classification:** Confidential — Engineering & Release Management  
**Release Branch:** `release/wrmspro-parity-audit`  
**Release HEAD:** `a72a566`  
**Base Commit:** `origin/main` (`fa84a3c`)  
**Production Domains:**  
- Marketing Website: `https://www.wrmspro.com.au/`  
- SaaS Web Application: `https://app.wrmspro.com.au/`  
**Author:** Principal Software Architect, SaaS Billing Engineer & Database Security Architect  
**Verdict:** RESOLVED & VERIFIED WITH 8 PASSING REGRESSION TESTS (3,663 TESTS PASSING GLOBALLY)

---

## 1. Executive Summary & Incident Definition

During production monitoring, a critical business logic defect was reported: **customers continued operating the WRMS Pro SaaS application even after their 14-day free trial had lapsed**.

An independent deep-dive audit of the production database (`wrms-pro-db-sydney-v2.cvkaau6iuzbq.ap-southeast-2.rds.amazonaws.com`), AWS Amplify deployment environment, Next.js authenticated layouts, and server action authorization wrappers uncovered that this defect was caused by a combination of **opt-in mutation gating, permissive route navigation filters, absent AWS EventBridge schedulers, and missing in-band lazy self-healing**.

As of commit `a72a566`, all root causes have been resolved, verified with zero regressions across all 252 test suites (3,663 tests passed), and tested under full PostgreSQL schema isolation.

---

## 2. Production Database & Infrastructure Evidence

### 2.1 Live RDS Audit (Read-Only)
On 2026-11-22, an audit script connecting directly to the production AWS RDS PostgreSQL cluster surveyed the live state of all organizations and subscriptions:
- **Total Registered Organizations:** 5
- **Total Subscriptions:** 5

Two active customer organizations were identified in production whose 14-day free trial had expired weeks ago, yet their records remained in `status = 'trialing'` and `license.plan = 'starter'`:
1. **Organization `cmvi24mwc0`:**
   - Registration Date: `2026-10-20`
   - `currentPeriodEnd`: `2026-11-03 04:37:18.064` (19 days past due)
   - Stored Status: `trialing`
   - Stored `license.plan`: `starter`
   - `stripeSubscriptionId`: `null` (Local 14-day trial)
2. **Organization `cmujqqprw0`:**
   - Registration Date: `2026-09-26`
   - `currentPeriodEnd`: `2026-10-10 17:34:00.000` (43 days past due)
   - Stored Status: `trialing`
   - Stored `license.plan`: `starter`
   - `stripeSubscriptionId`: `null` (Local 14-day trial)

### 2.2 AWS Amplify & EventBridge Audit
Inspection of the live AWS deployment via AWS CLI revealed:
- In AWS Amplify Console, the environment variable `WRMS_CRON_MODE` was set to `"external"`.
- Inspection of AWS EventBridge and Amazon EventBridge Scheduler in region `ap-southeast-2`:
  ```bash
  aws scheduler list-schedules --region ap-southeast-2
  # Result: { "Schedules": [] }
  aws events list-rules --region ap-southeast-2
  # Result: { "Rules": [] }
  ```
- **Zero external cron jobs or EventBridge rules existed to invoke `/api/v1/cron/check-subscriptions`.**

---

## 3. The 4 Interconnected Root Causes

### Root Cause 1: Opt-In Server Action Mutation Gating (112 Unguarded Actions)
In `src/lib/with-auth.ts`, subscription verification was implemented as an **opt-in parameter**:
```typescript
type WithAuthOptions<T = unknown> = {
  requiredPermissions?: PermissionInput[]
  requireSubscription?: boolean  // <-- OPTIONAL FLAG
  audit?: AuditEvent | AuditBuilder<T>
}
```
Inside `withAuth`:
```typescript
if (options.requireSubscription && !isSuperAdmin) {
  const { requireActiveSubscription } = await import('@/lib/features')
  await requireActiveSubscription(membership.organizationId)
}
```
An exhaustive AST analysis of the 117 Server Action files calling `withAuth` revealed that **only 5 files passed `requireSubscription: true`**:
1. `src/features/customers/Actions/customerActions.ts`
2. `src/features/inventory/Actions/inventoryActions.ts`
3. `src/features/quotes/Actions/quoteActions.ts`
4. `src/features/vehicles/Actions/serviceActions.ts`
5. `src/features/vehicles/Actions/vehicleActions.ts`

The remaining **112 action files had no subscription check**:
- Inspections (`createInspection`, `saveInspectionSection`, `completeInspection`)
- Purchase Orders (`createPurchaseOrder`, `receivePurchaseOrder`)
- Workboard & Scheduling (`moveServiceRecordStatus`, `scheduleServiceRecord`)
- Technicians & Timesheets (`clockIn`, `clockOut`, `createTimeEntry`)
- Tire Hotel (`storeTireSet`, `releaseTireSet`, `bookTireFitting`)
- Invoicing & Payments (`markServiceRecordPaid`, `createPayment`)
- Messaging & Communications (`sendCustomerMessage`, `dispatchReminder`)

Any expired trial user could execute these operations via UI interaction or direct API invocation because `withAuth` did not check subscription entitlements unless explicitly opted in.

### Root Cause 2: Permissive Layout Navigation Filter
In `src/app/(authenticated)/layout.tsx` (lines 112–119), the paywall navigation guard was restricted to:
```typescript
const isSubscriptionExpired =
  checkSubscription && planForSubscription(subscription) === 'free'

if (
  isSubscriptionExpired &&
  !pathname.startsWith('/settings') &&
  !pathname.startsWith('/auth') &&
  (pathname === '' || pathname === '/' || pathname.startsWith('/dashboard'))
) {
  redirect('/settings/subscription')
}
```
Because of the condition `(pathname === '' || pathname === '/' || pathname.startsWith('/dashboard'))`, an expired user who navigated directly to:
- `/work-orders`
- `/inspections`
- `/calendar`
- `/work-board`
- `/tire-hotel`
- `/inventory`
- `/quotes`
was **never redirected**. Combined with Root Cause 1, the user retained both full read and full write capabilities on deep routes.

### Root Cause 3: Amplify External Cron Mode Disabled In-Process Timers with Zero Triggers
In `src/lib/cron/jobs.ts`:
```typescript
export function shouldRunTimersInProcess(): boolean {
  return process.env.WRMS_CRON_MODE !== 'external'
}
```
Because `WRMS_CRON_MODE` was set to `"external"` in AWS Amplify, in-process timers were shut off. Because AWS EventBridge Scheduler was never configured by the infrastructure team, background sweeps never ran in production.

### Root Cause 4: Production Code (`fa84a3c`) Filtered Out Local Trials
In the code running on production Amplify (`fa84a3c`), `check-subscriptions.ts` queried subscriptions with:
```typescript
where: {
  status: { in: ['active', 'past_due', 'trialing'] },
  stripeSubscriptionId: { not: null }, // <-- Excluded local trials!
}
```
Local 14-day trials are created with `stripeSubscriptionId: null` (no credit card entered upon registration). Consequently, even if a sweep had executed, it would have skipped local trials entirely.

### Root Cause 5: Missing Real-Time Lazy Self-Healing
Neither `withAuth` nor `isSubscriptionActive` nor `getFeatures` triggered on-access database state transitions. As long as no cron ran, the database row remained indefinitely in `status = 'trialing'` and `license.plan = 'starter'`.

---

## 4. Engineering Fixes Implemented (Commit `a72a566`)

### 4.1 Universal Fail-Closed Guard in `src/lib/with-auth.ts`
`withAuth` was modified so that active subscription verification is mandatory by default in cloud mode (`WRMS_MODE === 'cloud'`):
```typescript
type WithAuthOptions<T = unknown> = {
  requiredPermissions?: PermissionInput[]
  /**
   * Whether an active subscription or valid 14-day free trial is required.
   * In cloud mode, defaults to true (fail-closed) so all operational mutations
   * are blocked if the trial has expired.
   * Set skipSubscriptionCheck: true (or requireSubscription: false) for billing,
   * plan selection, or account management actions that must remain accessible.
   */
  requireSubscription?: boolean
  skipSubscriptionCheck?: boolean
  audit?: AuditEvent | AuditBuilder<T>
}

// Inside withAuth:
const shouldCheckSub =
  options.skipSubscriptionCheck !== true &&
  options.requireSubscription !== false &&
  !isSuperAdmin &&
  process.env.WRMS_MODE === 'cloud'

if (shouldCheckSub || (options.requireSubscription === true && !isSuperAdmin)) {
  const { requireActiveSubscription } = await import('@/lib/features')
  await requireActiveSubscription(membership.organizationId)
}
```
If an organization's trial has expired, `requireActiveSubscription` throws `SubscriptionExpiredError`, returning:
```json
{
  "success": false,
  "error": "Your 14-day free trial has expired. An active subscription is required to perform this action. Please visit Settings -> Subscription to subscribe.",
  "code": "AUTHORIZATION_ERROR"
}
```

### 4.2 Comprehensive Navigation Redirect in `src/app/(authenticated)/layout.tsx`
Expanded the layout guard to cover all operational routes:
```typescript
const isSubscriptionExpired =
  checkSubscription && !data.isSuperAdmin && planForSubscription(subscription) === 'free'

// If subscription has expired without a paid plan, redirect all operational routes
// to /settings/subscription so the workshop cannot continue operating without subscribing.
// Settings and auth routes remain accessible for plan selection, billing and account management.
if (
  isSubscriptionExpired &&
  !pathname.startsWith('/settings') &&
  !pathname.startsWith('/auth')
) {
  redirect('/settings/subscription')
}
```
Any attempt to access `/work-orders`, `/inspections`, `/tire-hotel`, `/calendar`, or `/dashboard` immediately redirects to `/settings/subscription`. Super admins are exempted.

### 4.3 Real-Time Lazy Self-Healing in `src/lib/features.ts`
Added real-time self-healing to `isSubscriptionActive`:
```typescript
export async function isSubscriptionActive(
  organizationId: string,
  now: Date = new Date()
): Promise<boolean> {
  if (!isCloudMode()) return true
  const subscription = await getSubscriptionForOrg(organizationId)
  const plan = planForSubscription(subscription, now)

  // Lazily self-heal lapsed local 14-day free trials so the database status
  // transitions from 'trialing' to 'incomplete_expired' without requiring an external cron.
  if (
    plan === 'free' &&
    subscription &&
    !subscription.stripeSubscriptionId &&
    subscription.status === 'trialing' &&
    subscription.currentPeriodEnd &&
    now > subscription.currentPeriodEnd
  ) {
    import('./cron/check-subscriptions')
      .then(({ expireLocalTrial }) => expireLocalTrial(subscription.id, organizationId))
      .catch(() => {
        // Entitlement is already blocked by planForSubscription; ignore background error
      })
  }

  return plan !== 'free'
}
```
The moment an expired customer makes any request:
1. `planForSubscription` evaluates to `'free'` (grace period is 0 ms for trials).
2. The request is immediately blocked.
3. `expireLocalTrial` is triggered on the fly, updating `status: 'incomplete_expired'` and `license.plan: 'free'` in PostgreSQL.

### 4.4 Exemption of Critical Account & Billing Actions
Marked essential non-operational actions with `skipSubscriptionCheck: true` so expired users can manage billing, switch plans, or update their personal account:
- `src/features/subscription/Actions/subscriptionActions.ts`: `cancelSubscription`, `resumeSubscription`
- `src/features/settings/Actions/accountActions.ts`: `requestEmailChange`
- `src/features/settings/Actions/adoptBrowserTimezone.ts`: `adoptBrowserTimezone`
- `src/features/settings/Actions/deleteAccount.ts`: `deleteAccount`
- `src/features/settings/Actions/featureHintActions.ts`: `dismissFeatureHint`
- `src/features/settings/Actions/settingsActions.ts`: `getSetting`, `getSettings`, `dismissLicenseExpiryBanner`
- `src/features/notifications/Actions/notificationActions.ts`: `getNotifications`, `markNotificationRead`, `markAllNotificationsRead`, `deleteNotification`
- `src/features/onboarding/Actions/checklistActions.ts`: `getOnboardingChecklist`, `dismissOnboardingChecklist`
- `src/features/billing/Actions/billingActions.ts`: `getBillingHistory` (read-only)
- `src/features/settings/Actions/invoiceLayoutActions.ts`: `getInvoiceLayoutConfig`, `getQuoteLayoutConfig` (read-only)
- `src/features/search/Actions/searchActions.ts`: `getRecentCustomers`, `globalSearch` (read-only)

---

## 5. Automated Verification & Test Evidence

### 5.1 New Regression Test Suite
Created `src/__tests__/features/subscription/expired-trial-regression.test.ts` covering:
1. `blocks operational mutations by default when 14-day trial has expired` (PASSED)
2. `allows operational mutations when 14-day trial is active` (PASSED)
3. `allows non-operational actions when skipSubscriptionCheck: true is set even if trial is expired` (PASSED)
4. `allows super admin to execute actions regardless of organization subscription state` (PASSED)
5. `does not enforce subscription checks in self-hosted mode by default` (PASSED)
6. `lazily triggers expireLocalTrial when evaluating a lapsed local trial` (PASSED)
7. `does not trigger expireLocalTrial if the trial is still unexpired` (PASSED)
8. `throws SubscriptionExpiredError with custom action description when subscription is inactive` (PASSED)

### 5.2 Global Quality Gates
- **Vitest Full Suite:** 252 test files passed, 3,663 tests passed, 0 failures.
- **TypeScript Strict Compilation:** `npm run typecheck` passed (0 errors).
- **Tenant Isolation Gate:** `npm run check:tenancy` passed (0 unscoped queries across 45 models).
- **Network in Transaction Gate:** `npm run check:network-in-tx` passed (0 violations across 715 blocks in 231 files).
- **Full-Schema Isolation Gate:** `npm run check:full-isolation` passed (71/71 tables verified under RLS & FORCE RLS).

---

## 6. Required Production Deployment Action (For Release)

When deploying commit `a72a566` to production:
1. **EventBridge Scheduler Setup:**
   Run the scheduled jobs setup commands from `docs/operations/scheduled-jobs.md` to establish daily cron triggers for `/api/v1/cron/check-subscriptions` with `CRON_SECRET`.
2. **Instant Self-Healing:**
   Upon deployment, any interaction from the 2 expired production accounts (`cmvi24mwc0` and `cmujqqprw0`) will immediately trigger the lazy self-healing mechanism, transitioning their database status to `'incomplete_expired'` and funneling them directly to `/settings/subscription` to choose a plan.
