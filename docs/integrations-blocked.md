# Third-Party Integrations & Credentials Status (WRMS Pro Australia)

WRMS Pro runs a unified Integrations Connectors Platform (`integration_connections`, `integration_links`, `integration_jobs`, `integration_logs`) with AES-256-GCM credential sealing at rest (`src/features/integrations/Lib/vault.ts`), lock-guarded OAuth 2.0 refresh, exponential-backoff queued jobs with dead-lettering, and cursor-paged per-connection logs.

## Platform Env Vars & Third-Party Credentials Awaiting Setup

Where a vendor connector requires platform OAuth client credentials or paid vendor API keys that have not yet been supplied, the connector code is implemented and stays in **Available / Awaiting credentials** state — never faked as connected.

- **Xero** (`XERO_CLIENT_ID`, `XERO_CLIENT_SECRET`): Awaiting Origo One Xero AU developer app credentials and production redirect URI registration (`/api/integrations/xero/oauth/callback`).
- **QuickBooks Online** (`QUICKBOOKS_INTEGRATION_CLIENT_ID`, `QUICKBOOKS_INTEGRATION_CLIENT_SECRET`): Awaiting Intuit developer keys for AU GST sync (or tenant-owned client keys entered on `/settings/integrations/quickbooks`).
- **Zoho Books AU** (`ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`): Awaiting Zoho AU OAuth app credentials (or tenant-owned keys).
- **Google Calendar** (`GOOGLE_INTEGRATION_CLIENT_ID`, `GOOGLE_INTEGRATION_CLIENT_SECRET`): Supports platform OAuth credentials or per-workshop OAuth client credentials.
- **Microsoft 365 Calendar** (`MICROSOFT_INTEGRATION_CLIENT_ID`, `MICROSOFT_INTEGRATION_CLIENT_SECRET`): Supports platform OAuth credentials or per-workshop OAuth client credentials.
- **Zoom** (`ZOOM_INTEGRATION_CLIENT_ID`, `ZOOM_INTEGRATION_CLIENT_SECRET`): Supports platform OAuth credentials or per-workshop OAuth client credentials.
- **RegCheck AU** (`vehicle.regcheck.username`): Workshop-supplied RegCheck AU credentials.
- **Check Car Details** (`vehicle.checkcardetails.apiKey`): Workshop-supplied Check Car Details API key.
- **Open Labor Project** (`repair.openlabor.apiKey`): Workshop-supplied API key (note: North American model coverage caveat).
- **Vault Master Key** (`INTEGRATIONS_ENCRYPTION_KEY`): Recommended dedicated 32-byte hex key on Amplify (falls back via HKDF-SHA256 from `BETTER_AUTH_SECRET`).

## Regional Market Notes (Australia)

- **EU/Norway/UK-only services** (`Statens vegvesen`, `RDW Open Data`, `NHTSA (USA)`, `Vipps MobilePay`, `OpenAPI Automotive`) remain clearly labelled with regional disclaimers (`Not available for Australian rego/payments`) so Australian workshops do not hit silent errors.
- **MYOB & Australian Trade Parts Catalogues** (Burson/Repco): Blocked on partner API access & commercial developer agreements; interface contracts remain in `src/lib/integrations/` (`IntegrationBlockedError`).
