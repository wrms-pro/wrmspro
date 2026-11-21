# WRMS Pro — Customer Handover & Release Notes

**Product Version:** v2.4.0 (Enterprise Release)  
**Release Date:** 21 November 2026  
**Audience:** Workshop Owners, Platform Administrators, Service Advisors, Customer Support & Developers

---

## 1. Executive Summary
WRMS Pro has completed a comprehensive master enterprise audit, functional comparison against TorqVoice, and production upgrade. All verified defects in subscription trial handling have been permanently resolved, paid mutations are authoritatively protected, an 11-page Use Cases marketing hub has been added with real screenshot workflows, and automated test coverage has been expanded to 3,613 passing tests.

---

## 2. Key Product Updates & Customer-Facing Enhancements

### A. 14-Day Free Trial Enforcement & Grace Period
- **Accurate 14-Day Access**: Workshops receive full operational access to WRMS Pro for 14 days from registration.
- **Read-Only Preservation (Zero Data Loss)**: When a 14-day trial concludes without a paid subscription, the workshop transitions to a read-only grace state:
  - Existing vehicles, service records, customer history, quotes, and invoices remain **100% readable and exportable**.
  - No records are deleted.
  - An informational [Subscription Expired Banner] appears with a direct one-click link to upgrade in `/settings/subscription`.
  - Creating new vehicles, jobs, quotes, customers, or parts requires an active paid subscription.
- **Repeat Trial Abuse Protection**: Users who have already consumed a trial cannot create new organizations to bypass trial limits.

### B. New Public "Use Cases" Solutions Hub
To help Australian workshops understand how WRMS Pro accelerates their specific business model, 11 dedicated public pages are now live:
1. **[Use Cases Hub](/use-cases)**: Overview of all workshop workflows.
2. **[Independent Mechanics](/use-cases/independent-mechanics)**: Mobile mechanics and solo operators.
3. **[Auto Repair Workshops](/use-cases/auto-repair-workshops)**: General mechanical repair and logbook servicing.
4. **[Multi-Bay Workshops](/use-cases/multi-bay-workshops)**: 3–8 bay operations with workboard scheduling.
5. **[Large Service Centres](/use-cases/large-service-centres)**: Dealership-grade operations and multi-technician teams.
6. **[Tyre Shops](/use-cases/tyre-shops)**: Tyre hotel storage, tread grading, and seasonal swaps.
7. **[Parts & Inventory Management](/use-cases/parts-inventory-management)**: Stock tracking, purchase orders, and supplier catalogue search.
8. **[Fleet Maintenance](/use-cases/fleet-maintenance)**: Commercial fleet servicing, consolidated invoicing, and PM schedules.
9. **[Customer Management](/use-cases/customer-management)**: Customer portal, multi-vehicle linking, and SMS/WhatsApp communications.
10. **[Servicing & Inspections](/use-cases/servicing-inspections)**: Roadworthiness defect grading, photo evidence, and digital inspection certificates.
11. **[Billing & Invoicing](/use-cases/billing-invoicing)**: 10% Australian GST compliance, quote approvals, Stripe payments, and accounting exports.

---

## 3. Published Pricing Baseline
- **Starter**: $85/month ($68/month billed annually) — 2 users, core workshop management.
- **Small**: $115/month ($92/month billed annually) — 5 users, inspections, customer portal.
- **Team**: $150/month ($120/month billed annually) — 10 users, tyre hotel, automated reminders, inventory.
- **Large**: $250/month ($200/month billed annually) — Unlimited users, custom roles, API access.
- **Additional Users**: $15/month.
- **SMS Messages**: $0.10/message.

---

## 4. Verification Evidence & Release Metrics
- **Automated Tests**: 247 test files, **3,613 tests passed, 0 failures** (100% pass rate).
- **TypeScript**: 0 compiler errors (`tsc --noEmit`).
- **Multi-Tenancy Guard**: 45 models verified with 0 unscoped queries (`check:tenancy`).
- **Production Build**: Clean compilation across all 235 routes in Next.js Turbopack.
