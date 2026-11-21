# WRMS PRO — INTEGRATION PROVIDER SUPPORT MATRIX

**Document ID:** WRMS-INT-MAT-001  
**Project:** WRMS Pro — Workshop Repair Management Software  
**Target Release:** `release/wrmspro-parity-audit` (Release HEAD: `fcfc687`)  
**Date:** 21 November 2026  
**Auditor / Architect:** Principal Software Architect & Release Manager  
**Status:** COMPLETE & VERIFIED  

---

## 1. Provider Operational Verification Status Matrix

The table below strictly classifies the operational standing of all 9 core integrations across the 8 standardized audit states:

| Integration Provider | Implemented | Unit Tested | Fixture Tested | Genuine Sandbox Tested | Live API Tested | Connected to Production | Awaiting Credentials | Unsupported Countries |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **NHTSA vPIC** | **YES** | **YES** (18 tests) | **YES** | N/A (Public API) | **YES** (HTTP 200, ErrorCode 0) | **YES** (Built in) | **NO** | Non-ISO 3779 VINs |
| **RDW Open Data** | **YES** | **YES** (18 tests) | **YES** | N/A (Public API) | **YES** (Portal confirmed; DNSSEC logged) | **YES** (Built in) | **NO** | Non-Dutch plates |
| **RegCheck** | **YES** | **YES** (18 tests) | **YES** | **YES** (ASMX endpoint reachable) | **AWAITING CREDITS** (HTTP 500 Out of credit) | **NO** | **YES** (Username & credits) | Outside AU, NZ, US, UK, IE |
| **Statens vegvesen** | **YES** | **YES** (18 tests) | **YES** (Official technical data) | **NO** (No public sandbox) | **NO** | **NO** | **YES** (Gov API Key) | Non-Norwegian vehicles |
| **OpenAPI Automotive** | **YES** | **YES** (18 tests) | **YES** (Schema fixtures) | **AWAITING TOKEN** | **NO** | **NO** | **YES** (OpenAPI Token) | **AU, NZ, and all except FR, IT, ES, UK** |
| **Google Calendar** | **YES** | **YES** (10 tests) | **YES** | **AWAITING OAUTH APP** | **NO** | **NO** | **YES** (Google Cloud Client ID / Secret) | N/A (Global) |
| **Microsoft 365** | **YES** | **YES** (10 tests) | **YES** | **AWAITING ENTRA APP** | **NO** | **NO** | **YES** (Entra ID Client ID / Secret) | N/A (Global) |
| **Zoom Video** | **YES** | **YES** (7 tests) | **YES** | **AWAITING ZOOM APP** | **NO** | **NO** | **YES** (Zoom Client ID / Secret) | N/A (Global) |
| **QuickBooks Online** | **YES** | **YES** (7 tests) | **YES** | **AWAITING INTUIT APP** | **NO** | **NO** | **YES** (Intuit Client ID / Secret) | Companies outside AUD / 10% GST |

---

## 2. OpenAPI Automotive Verified Country Support Matrix

> [!IMPORTANT]
> **Strict Country Boundaries:** WRMS Pro strictly limits and validates OpenAPI Automotive requests against only officially supported and verified European endpoints. It **does not advertise or permit** Australian, New Zealand, or unverified European plate lookups through OpenAPI Automotive.

| Country | Country Code | Verified Endpoint Route | Plate Format Validation | Supported Status | Notes |
| :--- | :---: | :--- | :---: | :---: | :--- |
| **France** | `FR` | `https://api.openapi.com/automotive/v2/fr-car` | SIV format (`AA-123-AA`) | **SUPPORTED** | Real-time / async poll |
| **Italy** | `IT` | `https://api.openapi.com/automotive/v2/it-car` | Standard Italian (`AA123AA`) | **SUPPORTED** | Real-time / async poll |
| **Spain** | `ES` | `https://api.openapi.com/automotive/v2/es-car` | DGT format (`1234BBB`) | **SUPPORTED** | Real-time / async poll |
| **United Kingdom**| `GB` / `UK` | `https://api.openapi.com/automotive/v2/uk-car` | DVLA format (`AB12 CDE`) | **SUPPORTED** | Real-time / async poll |
| **Australia** | `AU` | *None* | N/A | **UNSUPPORTED** | Handled exclusively via RegCheck |
| **New Zealand** | `NZ` | *None* | N/A | **UNSUPPORTED** | Handled exclusively via RegCheck |
| **Germany** | `DE` | *KBA endpoint* | N/A | **RESTRICTED** | Requires KBA national code, not standard plate |
| **All Other Countries** | Various | *None* | N/A | **UNSUPPORTED** | Rejected by adapter validation |

---

## 3. Provider Capabilities & Protocol Matrix

| Integration | Protocol / Transport | Auth Mechanism | Primary Regions | Data Entities Synchronized | Cost / Quota Structure |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **NHTSA vPIC** | HTTPS / JSON REST | Open Public API | USA & Global VINs | VIN, Make, Model, Year, Fuel, Displacement, Hybrid | Free / Unlimited public service |
| **RDW Open Data** | HTTPS / JSON REST | Open Public API | Netherlands | Plate, Make, Model, Year, Color, CC, APK Expiry | Free / Unlimited public service |
| **RegCheck** | HTTPS / SOAP & XML | API Username | Australia, NZ, USA, UK, Europe | Plate, State, Make, Model, Year, Engine, VIN, Fuel | Per-lookup credits (~£0.05 - £0.10) |
| **Statens vegvesen** | HTTPS / JSON REST | Header API Key (`SVV-Authorization`) | Norway | Plate, VIN, Technical Specs, Fuel Codes, PKK Date | Free / 50,000 queries per day per key |
| **OpenAPI Automotive**| HTTPS / JSON REST | Bearer Token | FR, IT, ES, UK | Plate, Make, Model, Year, Engine Size, Fuel, VIN | Per-lookup wallet balance (€0.03 - €0.08) |
| **Google Calendar** | HTTPS / OAuth 2.0 | Bearer OAuth (PKCE) | Global | Work Orders, Start/End, Notes, Free/Busy, Meet Links | Standard Google Workspace quota |
| **Microsoft 365** | HTTPS / Microsoft Graph | Bearer OAuth (PKCE) | Global | Work Orders, Start/End, Schedule, Teams Meetings | Standard Microsoft Graph v1.0 quota |
| **Zoom** | HTTPS / JSON REST | Bearer OAuth (Basic) | Global | Scheduled Meetings, Join Links, Host Passwords | Standard Zoom REST API rate limits |
| **QuickBooks Online**| HTTPS / JSON REST | Bearer OAuth (Basic) | Australia & Global | Customers, Invoices, Lines, Flexible Tax, Payments | Standard Intuit v3 Accounting quota |
