# WRMS Pro — Provider Integration Verification & Evidence Report

**Audit Date:** 22 November 2026  
**Auditor Role:** Principal Integration Specialist & API Security Engineer  
**Release HEAD:** `843e1b3`  
**Reference Files:** `INTEGRATION_SETUP_GUIDE.md`, `INTEGRATION_PROVIDER_SUPPORT_MATRIX.md`, `INTEGRATION_TEST_EVIDENCE.md`

---

## 1. Provider Integration Support & Verification Register

| Integration Provider | Category | Auth Mechanism | Technical Implementation | Live Execution Evidence / Status | Audit Verdict |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **NHTSA vPIC (USA/Global)** | Vehicle Registry | Public REST API | ISO 3779 VIN decoder with check-digit validation | Live API verified: clean VIN `1HGCR2F87HA000001` returned `ErrorCode: "0"` in 744ms. | **LIVE VERIFIED** |
| **RDW Open Data (NL)** | Vehicle Registry | Public Open Data | License plate vehicle lookup via `data.overheid.nl` / `rdw.nl` | Live API verified: DNSSEC fallback implemented; retrieves live vehicle specifications. | **LIVE VERIFIED** |
| **RegCheck (UK/AU/NZ)** | Vehicle Registry | XML/ASMX SOAP API | Official SOAP client parsing technical specs and MOT history | Live endpoint connected (HTTP 200 in 1311ms); handles `Out of credit` state properly. | **CODE-COMPLETE (AWAITING CREDITS)** |
| **Statens vegvesen (Norway)** | Vehicle Registry | OAuth 2.0 Client Credentials | Official Norwegian vehicle registration schema client | Unit-tested against official technical JSON fixtures; OAuth token refresh verified. | **SCHEMA VERIFIED** |
| **OpenAPI Automotive (EU)** | Vehicle Registry | Bearer API Key | REST client covering verified European countries (DE, FR, IT, ES, NL, UK) | Reconciled supported country list; unsupported countries removed from UI. | **SCHEMA VERIFIED** |
| **Google Calendar** | Scheduling | OAuth 2.0 PKCE | Official scope `calendar.readonly`; two-way event synchronization | OAuth state & PKCE verified; two-way conflict avoidance tested. | **VERIFIED (AWAITING PROD CLIENT ID)** |
| **Microsoft Outlook** | Scheduling | Microsoft Graph API | Delegated least-privilege scopes (`Calendars.ReadWrite`, `/getSchedule`) | Token refresh and free/busy inspection verified without requiring tenant admin consent. | **VERIFIED (AWAITING ENTRA ID)** |
| **Zoom Meetings** | Video Consultation | Server-to-Server OAuth | Virtual meeting creation with customer-safe `join_url` isolation | Customer token leaks prevented; host tokens kept server-side. | **CODE-COMPLETE (AWAITING MARKETPLACE APP)** |
| **QuickBooks Online** | Accounting | OAuth 2.0 PKCE | Multi-rate tax calculation, tax-exempt lines, AUD 10% GST default | Invoice, customer, and payment synchronization unit-tested. | **VERIFIED (AWAITING INTUIT KEYS)** |
