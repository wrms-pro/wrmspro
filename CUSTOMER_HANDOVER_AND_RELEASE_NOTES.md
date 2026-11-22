# WRMS Pro — Customer Handover & Release Notes

**Product Version:** v2.4.0 (Enterprise Release)  
**Release Date:** 22 November 2026  
**Release Branch:** `release/wrmspro-parity-audit`  
**Release HEAD Commit:** `a72a566`  
**Audience:** Workshop Owners, Platform Administrators, Service Advisors, Customer Support & Operations  

---

## 1. Executive Summary

WRMS Pro v2.4.0 is an enterprise-grade release delivering robust multi-tenant security, authoritative commercial pricing alignment, full-featured automotive workshop bays, and a mathematically enforced 14-day free trial lifecycle.

Following a comprehensive audit of production database instances, Stripe subscription webhooks, and authenticated server actions, critical paywall leakage where expired-trial workshops continued operating has been permanently eliminated. All 117 Server Actions fail closed under cloud mode unless explicitly exempted for billing and account maintenance.

All capabilities are backed by **252 test suites containing 3,663 automated tests passing with zero failures**, strict TypeScript compilation, and 100% PostgreSQL Row-Level Security across all 71 tables.

---

## 2. Key Product Updates & Customer-Facing Enhancements

### A. Authoritative 14-Day Free Trial Hard Enforcement & Paywall Security
- **Deterministic 14-Day Trial Period**: Newly registered workshops receive 14 days of unrestricted operational access on the Starter tier (no credit card required).
- **Universal Fail-Closed Mutation Protection**: When the 14-day period elapses without an active paid subscription, all operational mutations (creating or editing work orders, inspections, customer records, quotes, appointments, tire hotel allocations, and inventory) are immediately rejected with an actionable error directing the user to Settings -> Subscription.
- **Automated Route Paywall Redirection**: Navigating to any workshop bay (`/work-orders`, `/inspections`, `/tire-hotel`, `/calendar`, `/quotes`, `/dashboard`, etc.) automatically redirects expired accounts directly to `/settings/subscription`.
- **Read-Only Preservation & Zero Data Loss**: Historical work orders, customer accounts, vehicles, and billing receipts remain safely preserved in the database. Customer data is never destroyed or truncated upon trial expiry.
- **In-Band Lazy Database Self-Healing**: Lapsed local trial records automatically transition to `'incomplete_expired'` and `'free'` upon first contact, eliminating dependency on external cron triggers.
- **Anti-Abuse Trial Safeguard**: Users who previously consumed a trial cannot register multiple organizations to obtain serial free trials; subsequent workshops start immediately in expired mode requiring plan activation.

### B. Public Solutions & Use Cases Marketing Hub
To assist Australian automotive workshops in selecting appropriate software workflows, 11 dedicated public pages are live on `https://www.wrmspro.com.au/use-cases`:
1. **[Use Cases Overview](/use-cases)**: End-to-end overview of workshop management workflows.
2. **[Independent Mechanics](/use-cases/independent-mechanics)**: Mobile mechanics and solo operators (Starter tier, mobile-first hoist view).
3. **[Auto Repair Workshops](/use-cases/auto-repair-workshops)**: General mechanical repair, logbook servicing, and digital inspections.
4. **[Multi-Bay Workshops](/use-cases/multi-bay-workshops)**: 3–8 bay operations with visual Kanban Workboard scheduling.
5. **[Large Service Centres](/use-cases/large-service-centres)**: High-volume workshops, multi-technician teams, and multi-location franchises.
6. **[Tyre Shops & Tyre Hotels](/use-cases/tyre-shops)**: Seasonal tyre set storage, tread depth grading, DOT age forecasting, and QR labels.
7. **[Parts & Inventory Management](/use-cases/parts-inventory-management)**: Stock control, barcode scanning, purchase orders, and supplier catalogues.
8. **[Fleet Maintenance](/use-cases/fleet-maintenance)**: Commercial fleet servicing, consolidated invoicing, and preventative maintenance intervals.
9. **[Customer Management & CRM](/use-cases/customer-management)**: Customer portal, multi-vehicle linking, SMS and WhatsApp communications.
10. **[Servicing & Inspections](/use-cases/servicing-inspections)**: Digital vehicle inspections (DVI), photo markups, defect catalogues, and tokenized share links.
11. **[Billing & Invoicing](/use-cases/billing-invoicing)**: Australian 10% GST compliance, online Stripe payments, quotes, and accounting exports.

---

## 3. Authoritative Pricing Model (Single Source of Truth)

All prices are in Australian Dollars (AUD) and incorporate 10% Australian GST:

| Plan Tier | Monthly Billing | Annual Billing (Effective Rate) | Included Team Seats | Extra Seat Price | SMS Rate |
|:---|:---:|:---:|:---:|:---:|:---:|
| **Starter** | **$85 / month** | **$816 / year** ($68 / mo) | **1 User** | $15 / user / mo | $0.10 / SMS |
| **Small** | **$115 / month** | **$1,104 / year** ($92 / mo) | **3 Users** | $15 / user / mo | $0.10 / SMS |
| **Team** | **$150 / month** | **$1,440 / year** ($120 / mo) | **6 Users** | $15 / user / mo | $0.10 / SMS |
| **Large** | **$250 / month** | **$2,400 / year** ($200 / mo) | **15 Users** | $15 / user / mo | $0.10 / SMS |

---

## 4. Quality Verification & Release Metrics

- **Automated Vitest Suite**: **252 test files passed, 3,663 tests passed, 0 failures** (100% pass rate).
- **TypeScript Strict Compilation**: 0 compiler errors (`tsc --noEmit`).
- **Multi-Tenancy Guard**: 45 tenant-owned models verified with 0 unscoped queries (`npm run check:tenancy`).
- **Network Call Guard**: 715 `withTenant` blocks checked with 0 network calls inside database transactions (`npm run check:network-in-tx`).
- **Full PostgreSQL Schema Isolation**: 71 of 71 tables verified with Row-Level Security (RLS) and `FORCE ROW LEVEL SECURITY` active (`npm run check:full-isolation`).
- **Stripe Webhook Idempotency**: Automated tests confirm duplicate webhook deliveries cannot trigger duplicate charges or seat corruption.
