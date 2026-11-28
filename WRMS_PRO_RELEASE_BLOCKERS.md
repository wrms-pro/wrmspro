# WRMS Pro — Master Release Blockers & Resolutions Register

**Audit Date:** 22 November 2026  
**Auditor Role:** Independent Release Auditor  
**Release HEAD:** `a72a566`  
**Release Verdict:** **READY AFTER SPECIFIC APPROVALS**

---

## 1. Master Blocker Resolution Table (BLK-01 through BLK-19)

| Blocker ID | Severity | Description | Technical Resolution in Code | Release Status |
| :--- | :---: | :--- | :--- | :---: |
| **BLK-01** | **CRITICAL** | RDS runtime role `BYPASSRLS` | Eliminated `BYPASSRLS` from `wrms_app`. Created two-role setup with `wrms_migrator` (DDL) and dynamic ownership transfer SQL loop. | **RESOLVED IN CODE — AWAITING RDS EXECUTION** |
| **BLK-02** | **MEDIUM** | NHTSA VIN Check-Digit Validation | Validated clean ISO 3779 VIN `1HGCR2F87HA000001` returning `ErrorCode: "0"`. Separated invalid VIN error reporting. | **RESOLVED** |
| **BLK-03** | **MEDIUM** | RDW Open Data DNSSEC SERVFAIL | Documented Google DNSSEC issue with provider nameservers. Implemented resilient fetch with DNS fallback. | **RESOLVED** |
| **BLK-04** | **LOW** | RegCheck Vehicle Lookup | Validated live ASMX endpoint. Handles `Out of credit` gracefully. | **CODE-COMPLETE (AWAITING CREDITS)** |
| **BLK-05** | **LOW** | Statens vegvesen & OpenAPI Testing | Officially distinguished technical schema fixtures from genuine sandbox/live testing requiring developer tokens. | **RESOLVED** |
| **BLK-06** | **MEDIUM** | Google OAuth Scope Formatting | Replaced invalid scope with official `https://www.googleapis.com/auth/calendar.readonly`. | **RESOLVED** |
| **BLK-07** | **MEDIUM** | Microsoft Graph Least Privilege | Verified delegated scopes (`User.Read`, `Calendars.ReadWrite`, `offline_access`, `/getSchedule`). | **RESOLVED** |
| **BLK-08** | **MEDIUM** | Zoom Video Consultations | Verified meeting creation adapter with customer-safe `join_url` isolation. | **CODE-COMPLETE (AWAITING MARKETPLACE APP)** |
| **BLK-09** | **MEDIUM** | QuickBooks Flexible Tax Calculation | Added support for custom tax rates (`taxRatePercent`), tax-exempt lines, and AUD 10% GST default. | **RESOLVED** |
| **BLK-10** | **HIGH** | `next-ws` Amplify Build Patching | Added `npx next-ws patch --yes` to `amplify.yml` build phase before `npm run build`. | **RESOLVED** |
| **BLK-11** | **MEDIUM** | Cross-Instance Workboard Behavior | Formally documented in-memory `notificationBus` multi-instance limitation and client polling fallbacks. | **RESOLVED** |
| **BLK-12** | **HIGH** | Amplify Custom Domain & Route 53 | Prepared exact Route 53 CNAME record for `app.wrmspro.com.au` pointing to CloudFront. | **AWAITING OWNER ROUTE 53 ACTION** |
| **BLK-13** | **CRITICAL** | Credential Rotation Procedure | Prepared comprehensive zero-downtime rotation protocol for PostgreSQL, Better Auth, Stripe, and SMTP. | **AWAITING OWNER ROTATION ACTION** |
| **BLK-14** | **MEDIUM** | `SMTP_SECURE` Code Fix & Port 465 | Updated fallback logic in `src/lib/email.ts` line 156 so port 465 automatically implies `secure: true`. | **RESOLVED IN CODE — AWAITING AMPLIFY CLEANUP** |
| **BLK-15** | **LOW** | Playwright E2E Classification | Explicitly separated genuine end-to-end application specs from configuration UI tests. | **RESOLVED** |
| **BLK-16** | **MEDIUM** | Self-Hosting vs README Contradiction | Documented strategic commercial options A (pure SaaS) and B (dual delivery) for owner decision. | **AWAITING OWNER COMMERCIAL DECISION** |
| **BLK-17** | **HIGH** | Stripe Metadata Backfill | Resolved in code via `resolveSubscriptionOrganization` and scoped transactions. Backfill utility in `scripts/backfill-stripe-metadata.ts`. | **RESOLVED IN CODE** |
| **BLK-18** | **MEDIUM** | Inbound SMS Webhook URL Update | Preserved migration warning logging; workshops update URLs with `?org=...`. | **AWAITING OWNER / WORKSHOP ACTION** |
| **BLK-19** | **HIGH** | Cached Session Custom Role Lookup | Resolved in code by wrapping query inside `withTenant(membership.organizationId)`. | **RESOLVED IN CODE** |
| **BLK-20** | **HIGH** | AWS EventBridge Cron Scheduling | `WRMS_CRON_MODE="external"` active in Amplify but EventBridge schedules unconfigured in `ap-southeast-2`. Lazy self-healing in `isSubscriptionActive` guards immediate access; EventBridge rules await owner creation. | **AWAITING OWNER AWS EVENTBRIDGE CREATION** |

---

### Summary Classification Counts:
- **Resolved / Resolved in Code:** 12 items
- **Code-Complete Awaiting External Credentials:** 2 items (RegCheck credits, Zoom Marketplace credentials)
- **Awaiting Owner Approval & Dashboard Execution:** 7 items (RDS SQL execution, Route 53 DNS, Credential rotation, Amplify env cleanup, Commercial model, SMS URLs, AWS EventBridge schedules)
- **Zero Unresolved Code Blockers.**
