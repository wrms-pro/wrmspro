# WRMS PRO — INTEGRATION PROVIDER SUPPORT MATRIX

**Document ID:** WRMS-INT-MAT-001  
**Project:** WRMS Pro — Workshop Repair Management Software  
**Target Release:** `release/wrmspro-parity-audit`  
**Date:** 21 November 2026  
**Status:** COMPLETE  

---

## 1. Provider Capabilities & Protocol Matrix

| Integration | Protocol / Transport | Auth Mechanism | Primary Regions | Data Entities Synchronized | Cost / Quota Structure |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **NHTSA vPIC** | HTTPS / JSON REST | Open Public API | USA & Global VINs | VIN, Make, Model, Year, Fuel, Displacement, Hybrid | Free / Unlimited public service |
| **RDW Open Data** | HTTPS / JSON REST | Open Public API | Netherlands | Plate, Make, Model, Year, Color, CC, APK Expiry | Free / Unlimited public service |
| **RegCheck** | HTTPS / SOAP & XML | API Username | Australia, NZ, USA, UK, Europe | Plate, State, Make, Model, Year, Engine, VIN, Fuel | Per-lookup credits (~£0.05 - £0.10) |
| **Statens vegvesen** | HTTPS / JSON REST | Header API Key (`SVV-Authorization`) | Norway | Plate, VIN, Technical Specs, Fuel Codes, PKK Date | Free / 50,000 queries per day per key |
| **OpenAPI Automotive**| HTTPS / JSON REST | Bearer Token | FR, IT, ES, PT, UK | Plate, Make, Model, Year, Engine Size, Fuel, VIN | Per-lookup wallet balance (€0.03 - €0.08) |
| **Google Calendar** | HTTPS / OAuth 2.0 | Bearer OAuth (PKCE) | Global | Work Orders, Start/End, Notes, Free/Busy, Meet Links | Standard Google Workspace quota |
| **Microsoft 365** | HTTPS / Microsoft Graph | Bearer OAuth (PKCE) | Global | Work Orders, Start/End, Schedule, Teams Meetings | Standard Microsoft Graph v1.0 quota |
| **Zoom** | HTTPS / JSON REST | Bearer OAuth (Basic) | Global | Scheduled Meetings, Join Links, Host Passwords | Standard Zoom REST API rate limits |
| **QuickBooks Online**| HTTPS / JSON REST | Bearer OAuth (Basic) | Australia & Global | Customers, Invoices, Lines, 10% GST, Payments | Standard Intuit v3 Accounting quota |

---

## 2. Vehicle Registries Technical Comparison

| Feature | NHTSA (USA) | RDW (Netherlands) | RegCheck (Australia & NZ) | Statens vegvesen (Norway) | OpenAPI Automotive (Europe) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Input Supported** | 17-char VIN | Dutch Plate | Plate + State | Norwegian Plate or VIN | Plate + Country |
| **Lookup Latency** | 250 - 500 ms | 150 - 300 ms | 400 - 900 ms | 200 - 450 ms | 500 - 1,500 ms (Async poll) |
| **Australian State Support** | N/A | N/A | **Yes (All 8 States/Territories)** | N/A | N/A |
| **Inspection Expiry Date** | No | **Yes (APK)** | No | **Yes (PKK / Kontrollfrist)** | No |
| **Engine Displacement** | Yes (DisplacementL) | Yes (Cilinderinhoud cc) | Yes (Engine / EngineSize) | Yes (Slagvolum cc) | Yes (EngineSize cc) |
| **Fuel Type Translation** | Gasoline, Diesel, EV, Hybrid | Gas, Diesel, EV, Hybrid | Petrol, Diesel, EV, Hybrid | Gasoline, Diesel, Electric, Hybrid | Essence, Diesel, Elettrica, Ibrida |
| **Color Mapping** | No | **Yes (Dutch -> English)** | Yes | Yes (Norwegian -> English) | Yes |
| **Customer Privacy** | No owner data returned | No owner data returned | No owner data returned | No owner data returned | No owner data returned |

---

## 3. Productivity & Ledger Sync Comparison

| Capability | Google Calendar | Microsoft 365 Calendar | Zoom Video | QuickBooks Online |
| :--- | :---: | :---: | :---: | :---: |
| **OAuth Flow** | Web Server Flow (PKCE) | Entra ID Common (PKCE) | Web Server (Basic Header) | Intuit Web Server (Basic Header) |
| **Token Refresh Window** | 3,600s (Offline Access) | 3,600s (Offline Access) | 3,600s (Refresh Token) | 3,600s (Refresh Token) |
| **Push Work Orders** | **Yes** | **Yes** | N/A | N/A |
| **Free/Busy Inspection** | **Yes (/freeBusy)** | **Yes (/getSchedule)** | N/A | N/A |
| **Video Meeting Link** | Yes (Google Meet) | Yes (Microsoft Teams) | **Yes (Dedicated Zoom Meeting)**| N/A |
| **Customer Safe Join Link** | Yes (Meet URL) | Yes (Teams Join URL) | **Yes (join_url password safe)**| N/A |
| **Host Secret Link Isolated**| N/A | N/A | **Yes (start_url protected)** | N/A |
| **Customer Auto-Creation** | N/A | N/A | N/A | **Yes (Matched by Email)** |
| **Line Items & Presets** | N/A | N/A | N/A | **Yes (Labor & Parts lines)** |
| **Australian 10% GST** | N/A | N/A | N/A | **Yes (TaxExcluded, 10% GST)** |
| **Integer Cents Precision** | N/A | N/A | N/A | **Yes (ADR-010 Compliant)** |
| **Sandbox Environment** | Google Cloud Test Users | Azure App Registrations | Zoom Development App | **Yes (Intuit Sandbox API)** |

---

## 4. Error Handling & Resilience Matrix

| Error Scenario | Provider | Behavior | Fallback / Recovery Strategy |
| :--- | :--- | :--- | :--- |
| **Invalid Plate / Unknown Vehicle** | All Registries | HTTP 404 / 204 or empty results | Returns user-friendly `NOT_FOUND` error; form remains editable for manual vehicle entry. |
| **Expired Access Token** | Google / Microsoft / Zoom / QuickBooks | HTTP 401 Unauthorized | Adapter triggers lock-guarded refresh token exchange. If refresh fails, flags connection as `Action Required`. |
| **Insufficient Account Credits** | RegCheck / OpenAPI | HTTP 500 ("No credits") or 402 | Returns explicit diagnostic prompting the workshop manager to top up provider credits. |
| **Invalid Credentials / API Key** | Statens vegvesen / OpenAPI | HTTP 401 / 403 Forbidden | Throws `VALIDATION_ERROR` instructing user to check the API key on the settings page. |
| **Rate Limit Exceeded** | All Providers | HTTP 429 Too Many Requests | Implements exponential backoff with jitter up to 3 retries. |
| **Network Timeout** | All Providers | AbortSignal Timeout (9,000 ms) | Gracefully aborts without blocking Next.js thread; prompts user to retry. |
