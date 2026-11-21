# WRMS PRO — INTEGRATION SETUP & USER GUIDE

**Document ID:** WRMS-INT-DOC-001  
**Product:** WRMS Pro — Workshop Repair Management Software  
**Target Audience:** Workshop Owners, Service Managers, Fleet Coordinators & System Administrators  
**Region:** Australia (`en-AU`, AUD, 10% GST, State Registrations) & Global Markets  
**Date:** 21 November 2026  

---

## 1. Overview & Navigation

WRMS Pro provides unified integration management from **Settings -> Integrations**.

The Integrations dashboard displays all available services categorized by capability:
- **Vehicle Registries:** NHTSA (USA), RDW Open Data (Netherlands), RegCheck (Australia & NZ), Statens vegvesen (Norway), OpenAPI Automotive (Europe).
- **Calendar & Scheduling:** Google Calendar, Microsoft 365 Calendar (Outlook).
- **Video Consultations:** Zoom Meetings.
- **Accounting & General Ledger:** QuickBooks Online (Intuit).
- **Messaging & SMS:** Twilio, Vonage, Telnyx, WhatsApp, Telegram, SMTP, Resend, Postmark, Mailgun, SendGrid, Amazon SES.
- **Payments:** Stripe, PayPal, Vipps MobilePay.

To configure any service, click **Connect** or **Manage** on its card to open its dedicated configuration panel.

---

## 2. Vehicle Registry Lookups

Vehicle registry lookups auto-fill vehicle specifications (make, model, year, VIN, fuel type, engine displacement, color) directly on the vehicle creation form (**Vehicles -> Add Vehicle**).

### A. NHTSA (USA & Worldwide VIN Decoding)
- **Status:** Built-in (No account or credentials required).
- **How to use:** On the vehicle form, enter any valid 17-character VIN and click **Look up VIN**.
- **Coverage:** Decodes manufacturer, model, model year, engine displacement, and electrification level across all global manufacturers registered with the US NHTSA database.

### B. RDW Open Data (Netherlands)
- **Status:** Built-in (No account or credentials required).
- **How to use:** Enter a Dutch license plate (e.g. `12-AB-34`) and click **Look up NL plate**.
- **Coverage:** Retrieves official Dutch vehicle registration records, commercial trade names, cylinder capacity, and APK inspection expiry dates.

### C. RegCheck (Australia & New Zealand)
- **Status:** Ready to connect (Requires a RegCheck account).
- **Setup Steps:**
  1. Navigate to **Settings -> Integrations -> RegCheck**.
  2. Enter your **RegCheck Account Username**.
  3. Select your **Default Country** (`Australia`).
  4. Select your **Default Australian State** (`NSW`, `VIC`, `QLD`, `WA`, `SA`, `TAS`, `ACT`, `NT`).
  5. Click **Save Configuration**.
  6. Click **Test Connection** to verify your credit balance.
- **How to use in the Workshop:**
  1. Open the vehicle form.
  2. Enter the Australian plate and state.
  3. Click **Look up AU/NZ plate**. WRMS Pro automatically queries the state register via `CheckAustralia`, populating make, model, year, engine size, fuel, color, and VIN.

### D. Statens vegvesen (Norway)
- **Status:** Ready to connect (Requires an API key from Statens vegvesen).
- **Setup Steps:**
  1. Open **Settings -> Integrations -> Statens vegvesen**.
  2. Enter your authorized API key from *Din side*.
  3. Click **Save Configuration** and **Test Connection**.
- **How to use:** Look up Norwegian vehicles by license plate (e.g. `EL12345`) or 17-character VIN. WRMS Pro auto-fills technical data and tracks the next mandatory inspection deadline (`kontrollfrist`).

### E. OpenAPI Automotive (Europe: France, Italy, Spain, Portugal, UK)
- **Status:** Ready to connect (Requires OpenAPI.com Bearer Token).
- **Setup Steps:**
  1. Open **Settings -> Integrations -> OpenAPI Automotive**.
  2. Enter your Bearer token from `console.openapi.com`.
  3. Select your primary European country (`United Kingdom`, `France`, `Italy`, `Spain`, or `Portugal`).
  4. Save configuration and verify via **Test Connection**.

---

## 3. Calendar & Scheduling Integrations

Calendar integrations provide bidirectional scheduling between WRMS Pro work orders and your team's external calendars.

### A. Google Calendar
- **Capabilities:** Push work orders, pull technician availability, generate Google Meet video links.
- **Setup Steps:**
  1. Go to **Settings -> Integrations -> Google Calendar**.
  2. Click **Connect with Google Calendar**.
  3. Log in to your Google Workspace or personal Google account.
  4. Grant calendar events and calendar list read permissions.
  5. Select your target calendar (e.g. *Main Workshop Calendar* or *Bay 1 Schedule*).
  6. Enable **Push Work Orders to Calendar**.
- **Technician Availability:** When scheduling appointments in WRMS Pro, the system queries Google Calendar's `/freeBusy` API to highlight busy technician slots and prevent double-booking.

### B. Microsoft 365 Calendar (Outlook)
- **Capabilities:** Push work orders to Outlook, schedule Microsoft Teams video consultations.
- **Setup Steps:**
  1. Go to **Settings -> Integrations -> Microsoft 365**.
  2. Click **Connect with Microsoft 365**.
  3. Authenticate with your Microsoft Entra ID (work/school) or Outlook.com account.
  4. Authorize `Calendars.ReadWrite` and `User.Read`.
  5. Choose whether to generate Microsoft Teams meeting links automatically on booked work orders.

---

## 4. Video Consultation Integration (Zoom)

The Zoom integration allows service advisors and technicians to conduct remote vehicle video inspections and explain diagnostic findings with customers.

- **Setup Steps:**
  1. Go to **Settings -> Integrations -> Zoom**.
  2. Click **Connect with Zoom**.
  3. Authorize the WRMS Pro App in your Zoom account.
- **Customer Security & Privacy:**
  - When a video consultation is created, WRMS Pro generates a customer-safe join link (`join_url`) with an encrypted password parameter.
  - The privileged host link (`start_url`) is kept strictly server-side and is never shared with customers or exposed on public invoice/booking URLs.
  - Join links can be included in appointment reminder emails and SMS messages.

---

## 5. Accounting Integration (QuickBooks Online)

The QuickBooks Online integration synchronizes your workshop revenue, customer records, and invoice payments directly into your general ledger.

### A. Australian GST (10%) & Integer Cents Compliance
- **10% GST Enforcement:** In accordance with the Australian Taxation Office (ATO) regulations, WRMS Pro applies exactly 10% Goods and Services Tax (GST) on taxable labor presets and inventory parts.
- **Integer Cents Preservation:** WRMS Pro complies with architectural standard ADR-010: currency amounts are stored as integer cents ($385.00 = 38500 cents) and mapped cleanly into QuickBooks line items without floating-point rounding errors.

### B. Setup Steps
1. Navigate to **Settings -> Integrations -> QuickBooks Online**.
2. Select your environment mode:
   - **Sandbox:** For testing with an Intuit developer sandbox account.
   - **Production (Live):** For live workshop accounting.
3. Click **Connect to QuickBooks**.
4. Log in to Intuit and select your Australian company file.
5. Intuit securely redirects back to WRMS Pro, storing your company `realmId` and OAuth tokens.
6. Click **Test Connection** to verify company ledger access.

### C. Operational Sync Lifecycle
1. **Customer Sync:** When an invoice is issued, WRMS Pro queries QuickBooks for an existing customer by email. If found, it links to the existing ledger account; if new, it creates the customer profile.
2. **Invoice Push:** Issued invoices are pushed to QuickBooks with invoice numbers, line-item descriptions, labor lines, parts lines, and 10% GST breakdown.
3. **Payment Sync:** Payments recorded in WRMS Pro (via Stripe, card terminal, EFT, or cash) are pushed to QuickBooks as `Payment` records linked directly to the corresponding invoice.

---

## 6. Disconnecting an Integration

To safely remove an integration:
1. Open **Settings -> Integrations**.
2. On any connected integration card, click **Disconnect**.
3. Confirm the disconnection in the confirmation prompt.
4. All OAuth tokens and credentials are immediately purged from `AppSetting`. Inactive payment providers are automatically removed from live customer checkout links.
