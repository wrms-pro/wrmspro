# WRMS Pro — SaaS Billing, Trial Lifecycle & Subscription Engineering Audit

**Audit Date:** 22 November 2026  
**Auditor Role:** SaaS Billing Specialist, Financial Systems Architect & Full-Stack Engineer  
**Release HEAD:** `843e1b3`  
**Primary Modules:** `src/features/subscription/`, `src/features/billing/`, `src/lib/pricing.ts`

---

## 1. Commercial Pricing Model & Tier Entitlements

Authoritative pricing configured in `src/lib/pricing.ts`:

| Subscription Plan | Monthly Price (AUD) | Annual Price (AUD) | Effective Monthly Rate | Included Technicians | Extra Technician Price | SMS Rate |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Starter** | **$85 / mo** | **$816 / yr** | $68 / mo (20% discount) | 1 Technician | $15 / mo | $0.10 / msg |
| **Small Team** | **$115 / mo** | **$1,104 / yr** | $92 / mo (20% discount) | 3 Technicians | $15 / mo | $0.10 / msg |
| **Team** | **$150 / mo** | **$1,440 / yr** | $120 / mo (20% discount) | 6 Technicians | $15 / mo | $0.10 / msg |
| **Large Workshop** | **$250 / mo** | **$2,400 / yr** | $200 / mo (20% discount) | 12 Technicians | $15 / mo | $0.10 / msg |

---

## 2. Strict 14-Day Free Trial Lifecycle Engineering

### A. Lifecycle Architecture:
1. **Creation**: When a workshop registers, `organization.trialEndsAt` is deterministically set to `now + 14 days` (exact integer timestamp).
2. **Active Trial (Days 0-14)**: Full access to all workshop features, mutations, work orders, inspections, and customer communications.
3. **Expiration (Day 14+)**:
   - Background sweep (`src/lib/cron/check-subscriptions.ts`) runs daily using distributed advisory leasing (`job_leases`).
   - If no active Stripe subscription exists, status updates to `EXPIRED`.
   - **Mutation Protection Boundary**: Every mutating server action is wrapped with `requireActiveSubscription(organizationId)` or `withAuth({ requireSubscription: true })`.
   - Any attempt to create or edit work orders, invoices, quotes, or inventory throws `SubscriptionExpiredError`.
4. **Read-Only Preservation (Zero Data Destruction)**:
   - Expired workshops retain complete read access to historical invoices, customer records, and vehicle service histories.
   - Existing customer records and financial data are never truncated or deleted.
5. **Renewal / Subscription**:
   - Customer completes checkout via Stripe Elements / Checkout.
   - Webhook `customer.subscription.created` or `checkout.session.completed` receives event, updates subscription record, and immediately re-enables all write operations.

### B. Trial Lifecycle Test Verification (`trial-enforcement-lifecycle.test.ts`):
- 10/10 tests pass verifying deterministic expiry, mutation rejection, read-only preservation, and instant reactivation.
