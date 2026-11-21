# WRMS PRO — INTEGRATION OPERATIONS RUNBOOK

**Document ID:** WRMS-INT-OPS-001  
**Project:** WRMS Pro — Workshop Repair Management Software  
**Target Release:** `release/wrmspro-parity-audit`  
**Classification:** Internal Production Operations & Site Reliability Engineering  
**Date:** 21 November 2026  

---

## 1. System Architecture & Component Overview

WRMS Pro connects to external providers through decoupled adapters located in `src/features/integrations/Adapters/`:

```
┌────────────────────────────────────────────────────────┐
│                   WRMS Pro Core                       │
│    Work Orders · Invoices · Bookings · Vehicles        │
└──────────────────────────┬─────────────────────────────┘
                           │
             ┌─────────────┴─────────────┐
             ▼                           ▼
┌─────────────────────────┐ ┌─────────────────────────┐
│   OAuth 2.0 Manager     │ │   Registry Adapters     │
│ (PKCE · Lock · Refresh) │ │ (Normalizers · Parsers) │
└────────────┬────────────┘ └────────────┬────────────┘
             │                           │
 ┌───────────┼───────────┐   ┌───────────┼───────────┐
 ▼           ▼           ▼   ▼           ▼           ▼
Google      M365       Zoom RegCheck   Vegvesen    OpenAPI
Calendar    Calendar   Meet Australia  Norway      Europe
```

All credentials and tokens are stored in the PostgreSQL database within `app_settings` isolated by `organizationId`.

---

## 2. Standard Operating Procedures (SOP)

### SOP-INT-01: Token Refresh Failure Recovery
**Symptom:** Workshop reports calendar events, Zoom meetings, or QuickBooks invoices failing to synchronize with `401 Unauthorized`.
**Root Cause:** The OAuth refresh token has been revoked, expired (e.g. Google 6-month idle or user password change), or rejected by the vendor.
**Procedure:**
1. Check tenant audit logs for recent `integration.*` actions.
2. In the WRMS Pro UI, navigate to **Settings -> Integrations**.
3. Locate the failing integration card (status will display `Available` or prompt for reconnect).
4. Have the workshop administrator click **Connect** to re-execute the OAuth 2.0 Web Server flow.
5. On successful callback, fresh access and refresh tokens are stored in `AppSetting`.
6. Click **Test Connection** to verify end-to-end connectivity.

### SOP-INT-02: Credit Exhaustion on Pay-Per-Query Registries
**Symptom:** Australian plate lookups fail with error: `RegCheck: account has insufficient credits`. European lookups fail with `OpenAPI Automotive: insufficient account balance (402)`.
**Procedure:**
1. Log in to the vendor portal:
   - RegCheck: `https://www.regcheck.org.uk/`
   - OpenAPI: `https://console.openapi.com/`
2. Top up account credits or wallet balance.
3. Once credits are added, test immediately from **Settings -> Integrations -> RegCheck -> Test Connection**.

### SOP-INT-03: Provider Outage or Degradation Handling
**Symptom:** Public APIs (NHTSA, RDW, or Statens vegvesen) respond with HTTP 500/503 or timing out after 9,000 ms.
**Procedure:**
1. Check official vendor status dashboards:
   - NHTSA vPIC Status
   - RDW Open Data Portal Status
   - Vegvesen Atlas status page
2. Confirm that WRMS Pro handles the outage gracefully:
   - In accordance with WRMS Pro resiliency standards, an external registry timeout aborts cleanly without taking down Next.js worker threads.
   - The vehicle form displays a clear notice: *"Registry did not answer. Try again in a moment, or fill details by hand."*
   - Technicians can proceed with manual vehicle entry; zero customer workflows are blocked.

---

## 3. Privacy, Anonymization & Regulatory Compliance

### Australian Privacy Principles (APP) & GDPR Standards
1. **Zero Owner Exposure:** None of the vehicle registry integrations (NHTSA, RDW, RegCheck, Vegvesen, OpenAPI) query or store registered vehicle keeper names or personal residential addresses from public databases. Only technical vehicle specifications (make, model, engine, fuel) are captured.
2. **License Plate Protection in Logs:** Diagnostic connection logs record query status and timestamps only; raw license plates and VINs are never committed to shared application logs or Sentry traces.
3. **Zoom Privileged URL Isolation:**
   - The customer portal and customer reminder SMS messages display only the customer-safe `join_url`.
   - The host privileged `start_url` (which contains account-level host tokens) is stored securely server-side and is never returned over public APIs.

---

## 4. Disaster Recovery & Database Backup

- Integration settings and tokens reside entirely within the `app_settings` table.
- Nightly automated PostgreSQL RDS snapshots in `ap-southeast-2` capture all integration states.
- Point-In-Time Recovery (PITR) is enabled for up to 35 days on AWS RDS.
- In the event of a tenant database restoration, OAuth tokens remain intact and do not require re-authentication unless the provider invalidated tokens during the downtime window.
