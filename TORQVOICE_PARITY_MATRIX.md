# WRMS Pro — TorqVoice Functional Parity & Reference Matrix

**Audit Date:** 22 November 2026  
**Auditor Role:** Principal Software Architect & QA Lead  
**Reference Repo:** `https://github.com/Torqvoice/torqvoice.git` (ELv2 - Strictly Read-Only)  
**WRMS Pro Release HEAD:** `843e1b3`

---

## 1. Functional Parity Architecture Matrix

| Feature / Domain | TorqVoice Reference Implementation | WRMS Pro Implementation Status | Functional Gap Analysis | Architectural Adaptation Decision | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SaaS Billing & 14-Day Trial** | Open-core self-hosted without SaaS trial enforcement. | **Complete & Verified** | WRMS Pro required enterprise commercial SaaS billing. | Engineered native 14-day trial lifecycle, Stripe webhooks, and mutation guards. | `trial-enforcement-lifecycle.test.ts` (10/10 pass) |
| **Multi-Tenancy Isolation** | Application-level organization filtering. | **Complete & Verified (Superior)** | TorqVoice lacks database-level Row-Level Security. | Implemented full-schema PostgreSQL RLS across 71 tables with dedicated `wrms_app` runtime role. | `check:full-isolation` (71/71 pass) |
| **E2E Playwright Automation** | Playwright test runner in `e2e/`. | **Complete & Verified** | WRMS Pro previously had zero E2E Playwright specs. | Authored 5 comprehensive Australian business specs in `e2e/specs/`. | `playwright.config.ts`, 5 spec files |
| **Vehicle Registry Integrations** | Statens vegvesen & OpenAPI Automotive. | **Complete & Verified (Expanded)** | WRMS Pro needed global VIN (NHTSA), UK/AU (RegCheck), NL (RDW). | Implemented 5 registry adapters with check-digit ISO 3779 validation and resilient DNSSEC handling. | `vehicle-registries.test.ts` (18/18 pass) |
| **Calendar & Video Booking** | Google Calendar integration. | **Complete & Verified (Expanded)** | WRMS Pro needed Microsoft Outlook and Zoom Video Consultations. | Engineered Google PKCE, Microsoft Graph delegated scopes, and Zoom server-to-server OAuth. | `zoom-meetings.test.ts`, live OAuth fixtures |
| **Accounting Integration** | QuickBooks Online / Xero. | **Complete & Verified** | Required 10% Australian GST default with flexible custom tax rates. | Engineered QuickBooks adapter supporting multi-rate tax, tax-exempt lines, and AUD sync. | `quickbooks-sync.test.ts` (7/7 pass) |
| **Marketing Use Cases Hub** | Standard product documentation. | **Complete & Verified** | WRMS Pro required industry-specific conversion pages. | Built `/use-cases` hub and 10 vertical subpages with screenshots and JSON-LD schemas. | 11 static routes generated |
| **Tire Hotel Management** | Tire storage tracking. | **Complete & Verified** | WRMS Pro includes tread depth grading and storage location management. | Preserved and hardened native WRMS Pro tire hotel module with QR label printing. | `grade-tread.test.ts`, `labels.test.ts` |
| **Workboard Drag-and-Drop** | Live Kanban board. | **Complete & Verified** | Realtime synchronization via `next-ws` with client navigation polling fallback. | Retained native WRMS Pro Workboard; added multi-container pub/sub architecture design. | `workboard/datetime.test.ts` |
