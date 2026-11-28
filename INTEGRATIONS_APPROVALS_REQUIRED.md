# WRMS PRO — INTEGRATIONS APPROVALS REQUIRED & CREDENTIAL PRE-REQUISITES

**Document ID:** WRMS-INT-APP-001  
**Project:** WRMS Pro — Workshop Repair Management Software  
**Target Release:** `release/wrmspro-parity-audit`  
**Date:** 21 November 2026  
**Auditor / Architect:** Principal Software Architect & Release Manager  
**Gate Status:** REVIEW COMPLETE — AWAITING PLATFORM DEVELOPER APP REGISTRATION  

---

## 1. Governance & Zero-Mutation Policy

In strict accordance with the WRMS Pro Production Security Policy:
1. **Zero Automated Mutations:** The engineering audit agent has made NO unauthorized modifications to live AWS infrastructure, production databases, Route 53 records, or external vendor consoles.
2. **Explicit Verification of Secrets:** All secrets, client IDs, and API tokens are managed via environment variables or encrypted `AppSetting` records. No live credentials have been committed to git or exposed in plain text.
3. **Dual Credential Architecture:** WRMS Pro supports both:
   - **Platform-Owned Apps:** Configured via AWS Amplify environment variables (`GOOGLE_INTEGRATION_CLIENT_ID`, etc.) enabling seamless one-click onboarding for all Australian workshops.
   - **Tenant-Owned Apps:** Entered by individual self-hosted or enterprise workshops via `Settings -> Integrations -> [Provider]`.

---

## 2. External Provider Developer App Requirements

Before Australian workshops can connect their live external accounts, the platform owner must register the following application credentials:

### 1. Google Cloud Console (Google Calendar & Meet)
- **Portal:** [Google Cloud Console](https://console.cloud.google.com/)
- **Project Name:** `WRMS Pro Production`
- **APIs to Enable:**
  - Google Calendar API (`calendar-json.googleapis.com`)
- **OAuth Consent Screen:**
  - User Type: External
  - App Name: `WRMS Pro`
  - Support Email: `support@wrmspro.com.au`
  - Authorized Domains: `wrmspro.com.au`
- **Scopes Required:**
  - `openid`
  - `email`
  - `https://www.googleapis.com/auth/calendar.events` (Narrow events scope)
  - `https://www.googleapis.com/auth/calendar.calendarlist.readonly` (Read calendar names)
- **Authorized Redirect URIs:**
  - Production: `https://app.wrmspro.com.au/api/integrations/oauth/google/callback`
  - Staging/Local: `http://localhost:3000/api/integrations/oauth/google/callback`
- **Environment Variables to Set in AWS Amplify:**
  - `GOOGLE_INTEGRATION_CLIENT_ID=<client-id>.apps.googleusercontent.com`
  - `GOOGLE_INTEGRATION_CLIENT_SECRET=<client-secret>`

---

### 2. Microsoft Entra ID (Microsoft 365 Calendar & Teams)
- **Portal:** [Microsoft Azure Portal / Entra Admin Center](https://portal.azure.com/)
- **Registration Type:** Multi-tenant accounts and personal Microsoft accounts (`common` endpoint)
- **Supported Account Types:** Accounts in any organizational directory and personal Microsoft accounts (e.g. Skype, Xbox, Outlook.com)
- **Redirect URIs (Web):**
  - Production: `https://app.wrmspro.com.au/api/integrations/oauth/microsoft/callback`
  - Staging/Local: `http://localhost:3000/api/integrations/oauth/microsoft/callback`
- **API Permissions (Microsoft Graph - Delegated):**
  - `openid`
  - `email`
  - `offline_access`
  - `User.Read`
  - `Calendars.ReadWrite`
- **Environment Variables to Set in AWS Amplify:**
  - `MICROSOFT_INTEGRATION_CLIENT_ID=<entra-app-client-id>`
  - `MICROSOFT_INTEGRATION_CLIENT_SECRET=<entra-app-client-secret>`

---

### 3. Zoom App Marketplace (Remote Video Consultations)
- **Portal:** [Zoom App Marketplace](https://marketplace.zoom.us/)
- **App Type:** General App (OAuth)
- **Intended Audience:** Multiple users on your account (or account-level app)
- **Redirect URL for OAuth:**
  - Production: `https://app.wrmspro.com.au/api/integrations/oauth/zoom/callback`
  - Staging/Local: `http://localhost:3000/api/integrations/oauth/zoom/callback`
- **Scopes Required:**
  - `meeting:write:meeting`
  - `meeting:update:meeting`
  - `meeting:delete:meeting`
  - `meeting:read:meeting`
  - `user:read:user`
- **Environment Variables to Set in AWS Amplify:**
  - `ZOOM_INTEGRATION_CLIENT_ID=<zoom-client-id>`
  - `ZOOM_INTEGRATION_CLIENT_SECRET=<zoom-client-secret>`

---

### 4. Intuit Developer Portal (QuickBooks Online)
- **Portal:** [Intuit Developer Portal](https://developer.intuit.com/)
- **App Name:** `WRMS Pro Accounting Connector`
- **Target Products:** QuickBooks Online Accounting API
- **Redirect URIs:**
  - Production: `https://app.wrmspro.com.au/api/integrations/oauth/quickbooks/callback`
  - Staging/Local: `http://localhost:3000/api/integrations/oauth/quickbooks/callback`
- **Scopes Required:**
  - `com.intuit.quickbooks.accounting`
- **Environment Variables to Set in AWS Amplify:**
  - `QUICKBOOKS_INTEGRATION_CLIENT_ID=<intuit-client-id>`
  - `QUICKBOOKS_INTEGRATION_CLIENT_SECRET=<intuit-client-secret>`

---

### 5. RegCheck (Australia & New Zealand Plate Lookups)
- **Portal:** [RegCheck.org.uk](https://www.regcheck.org.uk/)
- **Account Requirement:** Paid username with purchased vehicle search credits.
- **Credit Consumption:** Typically £0.05 - £0.10 per successful plate lookup.
- **Configuration Level:** Set either per tenant in `/settings/integrations/regcheck` or globally:
  - `REGCHECK_USERNAME=<master-username>`

---

### 6. Statens vegvesen (Norway Technical Vehicle Register)
- **Portal:** [Statens vegvesen Din Side](https://www.vegvesen.no/)
- **Requirement:** Authorized API Key issued under Norwegian electronic ID (BankID).
- **Quota:** 50,000 free technical vehicle queries per day.
- **Configuration Level:** Set per tenant in `/settings/integrations/vegvesen` or globally:
  - `VEGVESEN_API_KEY=<svv-apikey>`

---

### 7. OpenAPI.com Automotive (European Vehicle Data)
- **Portal:** [OpenAPI.com Console](https://console.openapi.com/)
- **Requirement:** Active account with prepaid wallet balance.
- **Configuration Level:** Set per tenant in `/settings/integrations/openapi-automotive` or globally:
  - `OPENAPI_AUTOMOTIVE_TOKEN=<bearer-token>`

---

## 3. Production Environment Approval Checklist

| Provider | Client ID Registered | Client Secret Saved | Redirect URI Configured | OAuth Consent Approved | Environment Variable Set | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Google Calendar** | [ ] | [ ] | [ ] | [ ] | [ ] | Pending Approval |
| **Microsoft 365** | [ ] | [ ] | [ ] | [ ] | [ ] | Pending Approval |
| **Zoom** | [ ] | [ ] | [ ] | [ ] | [ ] | Pending Approval |
| **QuickBooks Online** | [ ] | [ ] | [ ] | [ ] | [ ] | Pending Approval |
| **RegCheck** | [ ] | N/A | N/A | N/A | [ ] | Ready for Key |
| **Statens vegvesen** | [ ] | N/A | N/A | N/A | [ ] | Ready for Key |
| **OpenAPI Automotive**| [ ] | N/A | N/A | N/A | [ ] | Ready for Token |
| **NHTSA vPIC** | N/A | N/A | N/A | N/A | N/A | **ACTIVE (No Key Required)** |
| **RDW Open Data** | N/A | N/A | N/A | N/A | N/A | **ACTIVE (No Key Required)** |

---

## 4. Security & Isolation Guarantee

1. **Least-Privilege Scopes:** All requested OAuth scopes are strictly limited to the operational requirements of WRMS Pro. No broader administrative, contact list, or mailbox scopes are requested.
2. **Token Encryption:** Refresh tokens and access tokens are stored in the PostgreSQL database within `AppSetting` scoped to each workshop's `organizationId`.
3. **PKCE Mandatory:** Authorization code exchange for Google, Microsoft, and Zoom enforces RFC 7636 PKCE with cryptographic `S256` hashing to prevent authorization code interception attacks.
4. **State Expiration:** Temporary OAuth states expire after 15 minutes and are deleted immediately upon single use.
