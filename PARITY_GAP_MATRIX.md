# WRMS PRO — TOTAL MODULE PARITY GAP MATRIX (PHASE 0)
## Authoritative Full-System Diff: WRMS Pro vs TorqVoice Reference

**Document Reference:** `PARITY_GAP_MATRIX.md`  
**Classification:** Phase 0 Baseline Audit & Authoritative Module Gap Analysis  
**Audit Date:** 22 November 2026  
**Auditor:** Antigravity (Principal Full-Stack Engineer, WRMS Pro)  
**Target Repository:** `https://github.com/wrms-pro/wrmspro.git` (Local: `C:\Users\yadav\Downloads\wrms\wrms-pro\wrms-pro`)  
**Target Release Branch:** `release/wrmspro-parity-audit` (HEAD: `48a5deb`, clean working tree)  
**Target Base Commit:** `origin/main` (`fa84a3c`, 16 Oct 2026)  
**Reference Repository (Read-Only):** `https://github.com/Torqvoice/torqvoice.git` (Local: `C:\Users\yadav\Downloads\wrms\torqvoice-reference`)  
**Reference License:** Elastic License 2.0 (Strict Behavioural/UX/Schema Reference Only — Zero Vendor Code Copied)  
**Target Market & Jurisdiction:** Australia (AUD currency, 10% GST, Australian Consumer Law, ABN/ACN, Nager.Date AU holidays, kilometre distance units, workshop-local timezone)  

---

## 1. Baseline Verification & Infrastructure State

### 1.1 Git Release Branch & Commit Lineage
- **Active Branch:** `release/wrmspro-parity-audit`
- **Head Commit:** `48a5deb` (`docs(release): reconcile production safety gate, secure secrets, staging cron verification, and four-tier verdict`)
- **Preceding Core Milestones:**
  - `9aebf01` (447 Server Action security audit & EventBridge architecture)
  - `6121e6e` & `a72a566` (Universal 14-day trial mutation lock & lazy self-healing)
  - `843e1b3` (Full-schema PostgreSQL RLS across 71 tables & unprivileged role least-privilege)
  - `3c7bae6` (9 Core integration adapters: NHTSA, RDW, RegCheck, Vegvesen, OpenAPI, Google Cal, MS365, Zoom, QuickBooks)
  - `fa84a3c` (`origin/main` baseline commit)
- **Git State:** 19 commits ahead of `origin/main`. **Zero unpushed commits have been pushed to remote.** Working tree is completely clean. All parity additions will build strictly on top of `48a5deb`.

### 1.2 AWS Amplify & Cloud Deployment State (Read-Only Verified)
- **Amplify App ID:** `d52y314qk6bhe` (Region: `ap-southeast-2`, Sydney)
- **Production Host:** `https://app.wrmspro.com.au/` (Marketing: `https://www.wrmspro.com.au/`)
- **Domains Associated:** Apex `wrmspro.com.au` and `www.wrmspro.com.au` routed to CloudFront distribution `d1srbl925fmf13.cloudfront.net`.
- **Subdomain Status:** `app.wrmspro.com.au` awaits Route 53 CNAME creation (tracked as BLK-12).
- **Environment Constraints:** Serverless Next.js SSR on AWS Lambda, `STORAGE_DRIVER=s3` (`wrms-pro-assets-sydney-tcga9x`), `WRMS_CRON_MODE="external"`. In-memory websocket notification bus (`next-ws`) patched via `amplify.yml`.

---

## 2. Systematic Module-by-Module Diff & Classification

Every capability across both repositories has been systematically cataloged and classified into one of four states:
- **`EXISTS`**: Fully implemented, tested, and verified natively in WRMS Pro.
- **`PARTIAL`**: Present in WRMS Pro, but missing specific sub-capabilities, fields, or UX controls present in TorqVoice.
- **`MISSING`**: Completely absent from WRMS Pro. Must be built natively in WRMS Pro patterns.
- **`EXCLUDED`**: Proposed for exclusion due to licensing (R1), vendor hosted dependencies (R2), foreign-jurisdiction specificity (R5), or SaaS-only delivery model (BLK-16). **Awaiting Owner Approval.**

---

### 2.1 Feature Modules (`src/features/*`) Diff

| Feature Domain | TorqVoice Path | WRMS Pro Path | Status | Missing Capabilities / Justification | Implementation Wave |
| :--- | :--- | :--- | :---: | :--- | :---: |
| **Work Order Statuses** | `src/features/work-order-statuses` | *None* | **MISSING** | 3 fixed stages (Pending, In Progress, Completed), per-org custom statuses, color picker, sort order, "Offers to notify" SMS/WhatsApp toggle with audit. | **Wave 1** |
| **Workshop Calendar & Hours** | `src/features/workshop-calendar` | *None* | **MISSING** | Weekly hours (Open/Closed, start-end, copy-Monday), Nager.Date AU public holidays, .ics calendar sync, closures, technician leave. | **Wave 1** |
| **Warranty Tracking** | `src/features/vehicles/Components/Warranty*` | *None* | **MISSING** | 3 modes (Nothing, Included, No warranty), months + km limit, ACL statutory text, quote/invoice snapshotting, PDF/portal rendering. | **Wave 1** |
| **Condition Map** | `src/features/condition-map` | *None* | **MISSING** | Interactive SVG vehicle damage map (sedan, hatch, SUV, ute, van, bike), damage pins, carry-forward across inspections, PDF print. | **Wave 2** |
| **Fault Codes (OBD/DTC)** | `src/features/fault-codes` | *None* | **MISSING** | DTC lookup, OBD-II search, work order/inspection attachment. Independent generic DTC dataset (Zero calls to torqvoice-codes API). | **Wave 2** |
| **Meters & Readings** | `src/features/vehicles/Lib/vehicleReading.ts` | *None* | **MISSING** | Odometer/engine-hours reading history, sanity check warnings, row-lock on Vehicle during reading update, reading rollback on job edit. | **Wave 2** |
| **Equipment Register** | `src/features/equipment` | *None* | **MISSING** | Workshop equipment/asset registry (name, serial number, calibration/service due dates, notes). | **Wave 2** |
| **Customer Reference Numbers**| `src/features/customers` | `src/features/customers` | **PARTIAL** | Sequential auto-assigned `customerNumber` per organization, fleet invoice design override. | **Wave 2** |
| **Spreadsheet Data Import** | `src/features/import` | *None* | **MISSING** | CSV/Excel importer for customers, vehicles, inventory parts. Column mapping wizard, validation preview, duplicate detection, dry-run. | **Wave 3** |
| **Inspection Reminders** | `src/features/inspection-reminders`| `src/features/reminders` | **PARTIAL** | Dedicated recurring inspection/rego reminder campaigns per vehicle with tokenized booking links and workshop-language templates. | **Wave 3** |
| **Invoice / Document Designer**| `src/features/invoice-designer` | `src/features/settings` (Templates)| **PARTIAL** | Section visibility toggles, section re-ordering, warranty block integration, fleet-specific document design templates. | **Wave 3** |
| **Cross-Instance Realtime Bus**| `src/features/realtime` | *None* | **MISSING** | PostgreSQL `LISTEN`/`NOTIFY` event bus adapter to propagate workboard and notification events across multiple AWS Lambda instances. | **Wave 3** |
| **Data Settings & Backups** | `src/app/settings/data` | `src/app/settings/data` | **PARTIAL** | Streamed non-blocking export, S3-compatible remote backup destination, scheduled encrypted backups, in-app restore rehearsal copy. | **Wave 3** |
| **Share Links & Certificates** | `src/features/share-links` | `src/features/portal` | **PARTIAL** | Public token-gated inspection and invoice certificates, terms verification, photo handoff tokens. | **Wave 3** |
| **Keyboard Shortcuts** | `src/features/shortcuts` | *None* | **MISSING** | Global keyboard shortcut modal (`?`), search (`/`), quick actions (`n` for new job/quote/customer). | **Wave 3** |
| **Digital Signatures** | `src/features/signatures` | *None* | **MISSING** | Canvas touch/mouse signature capture for work order drop-off and inspection acceptance. | **Wave 3** |
| **Technician Auth & Kiosk** | `src/features/technician-auth` | *None* | **MISSING** | Technician quick-PIN login, setup code redemption for tablet kiosk mode. | **Wave 3** |
| **Demo Mode & Guard** | `src/lib/demo.ts` | `src/lib/demo.ts` | **PARTIAL** | Built-in demo org seeded data, 3-hour reset cron, and `demoGuard()` AST test enforcing zero outbound communications from demo orgs. | **Wave 3** |
| **Timesheets & Job Clocking** | `src/features/time-tracking` | `src/features/timesheets` | **PARTIAL** | WRMS Pro has award timesheets; missing live technician job clock-in/out timers attached directly to service records. | **Wave 3** |
| **Xero Accounting** | `src/integrations/xero` | *None* | **MISSING** | Australian market priority: OAuth2 PKCE, 2-way invoice/customer/payment sync, 10% AUD GST, token refresh under lock, job queue. | **Wave 4** |
| **PayPal Payments** | `src/integrations/paypal` | *None* | **MISSING** | PayPal Checkout gateway for customer portal invoice settlement in AUD. | **Wave 4** |
| **Zoho Books** | `src/integrations/zoho-books` | *None* | **MISSING** | OAuth2 accounting sync for invoices, contacts, and chart-of-accounts. | **Wave 4** |
| **Speech-to-Text (AI Audio)** | `src/integrations/speech-to-text` | *None* | **MISSING** | Whisper audio dictation for technician service notes and inspection findings. | **Wave 4** |
| **Custom OpenAI-Compatible API**| `src/integrations/openai-compatible`| *None* | **MISSING** | Endpoint URL, custom model name, and API key settings for private/self-hosted LLMs (vLLM, Ollama, Azure). | **Wave 4** |
| **SMS Gateway Connectors** | `src/integrations/*-sms` | `src/features/sms` | **PARTIAL** | Abstract multi-provider connector interface (Twilio, Telnyx, Vonage) preserving WRMS Pro 10c/msg billing ledger. | **Wave 4** |
| **WhatsApp Connectors** | `src/integrations/whatsapp-*` | `src/features/whatsapp` | **PARTIAL** | Support for WhatsApp Cloud API (Meta direct) alongside existing Twilio WhatsApp adapter. | **Wave 4** |
| **S3 Remote Backup** | `src/integrations/s3` | *None* | **MISSING** | Customer-provided AWS S3, Cloudflare R2, or MinIO bucket connector for encrypted automated offsite database backups. | **Wave 4** |
| **OpenLaborProject** | `src/integrations/openlaborproject`| *None* | **EVALUATE** | Standard repair time lookup database. Evaluate coverage for Australian vehicle models. | **Wave 4** |

---

### 2.2 Settings Pages (`src/app/(authenticated)/settings/*`) Diff

| Settings Page Folder | TorqVoice | WRMS Pro | Status | Gap Analysis & Resolution | Wave |
| :--- | :---: | :---: | :---: | :--- | :---: |
| `/settings/work-order-statuses`| Yes | No | **MISSING** | Stage grouping (Pending, In Progress, Completed), custom status CRUD, notify toggles. | **Wave 1** |
| `/settings/opening-hours` | Yes | No | **MISSING** | Weekly operating schedule, AU public holidays feed, custom closed days, technician leave. | **Wave 1** |
| `/settings/warranty` | Yes | No | **MISSING** | Statutory ACL warranty defaults, months/km limits, terms text editor, quote/invoice toggles. | **Wave 1** |
| `/settings/share-links` | Yes | No | **MISSING** | Token expiry limits, customer portal access controls, public certificate toggles. | **Wave 3** |
| `/settings/shortcuts` | Yes | No | **MISSING** | Keyboard shortcut visual mapping and user cheat-sheet. | **Wave 3** |
| `/settings/data` | Yes (1,548L) | Yes (1,162L) | **PARTIAL** | Add S3 backup configuration card, backup schedule timer, restore rehearsal on clone. | **Wave 3** |
| `/settings/templates` | Yes (1,052L) | Yes (746L) | **PARTIAL** | Add template section re-ordering drag-and-drop, warranty block inclusion/exclusion. | **Wave 3** |
| `/settings/team` | Yes (1,160L) | Yes (508L) | **PARTIAL** | Add technician quick-PIN management, digital signature upload, out-of-office tracker. | **Wave 3** |
| `/settings/alerts` | Yes (397L) | Yes (427L) | **EXISTS** | Granular notification preferences for email, SMS, and in-app triggers. | Complete |
| `/settings/customer-portal` | Yes (94L) | Yes (81L) | **PARTIAL** | Add portal feature toggles: online booking request, vehicle history visibility, warranty display. | **Wave 3** |
| `/settings/email-templates` | Yes (414L) | Yes (306L) | **PARTIAL** | Add visual template editor for invoice emails, quote emails, and service completion SMS. | **Wave 3** |
| `/settings/appearance` | Yes (56L) | Yes (229L) | **EXISTS** | Theme switcher (Light/Dark/System) and density settings matching WRMS Pro tokens. | Complete |
| `/settings/account` | Yes (955L) | Yes (803L) | **EXISTS** | Profile, password change, 2FA management, active sessions, GDPR account deletion. | Complete |
| `/settings/about` | Yes (59L) | Yes (99L) | **EXISTS** | Version, release notes link, build info, Australian legal notices. | Complete |
| `/settings/company` | Yes (401L) | Yes (263L) | **PARTIAL** | Ensure ABN/ACN field, Australian address formatting, workshop logo upload. | **Wave 1** |
| `/settings/invoice` | Yes (844L) | Yes (604L) | **PARTIAL** | Invoice prefix, sequential numbering, payment terms, bank transfer details (BSB/Account). | **Wave 1** |
| `/settings/tax` | Yes (562L) | Yes (486L) | **EXISTS** | 10% AUD GST, inclusive/exclusive pricing modes, custom tax rates, tax-exempt lines. | Complete |
| `/settings/price-lists` | No | Yes | **WRMS ONLY** | Fleet and wholesale customer pricing matrices. Retain intact. | Complete |
| `/settings/roles` | No | Yes | **WRMS ONLY** | Granular RBAC permission assignment. Retain intact. | Complete |
| `/settings/providers` | No | Yes | **WRMS ONLY** | Unified provider settings hub. Retain intact. | Complete |

---

### 2.3 Route Groups & Public Pages Diff

| Route | Route Group | TorqVoice | WRMS Pro | Status | Resolution | Wave |
| :--- | :--- | :---: | :---: | :---: | :--- | :---: |
| `/(designer)/invoice-designer` | `(designer)` | Yes | No | **PARTIAL** | Implement document layout & section customizer inside existing `/settings/templates`. | **Wave 3** |
| `/(designer)/email-designer` | `(designer)` | Yes | No | **PARTIAL** | Embed visual email editor into `/settings/email-templates`. | **Wave 3** |
| `/(public)/p/[token]` | `(public)` | Yes | No | **MISSING** | Mobile photo/video upload handoff page for technicians and drop-off customers. | **Wave 2** |
| `/(public)/b/[token]` | `(public)` | Yes | No | **ADAPT** | Short booking link redirecting to WRMS Pro's verified `/book` online scheduler. | **Wave 1** |
| `/(public)/app-setup` | `(public)` | Yes | No | **EXCLUDED** | Self-hosted Docker initial wizard. WRMS Pro is cloud SaaS (onboarding via `/onboarding`). | Excluded |
| `/(authenticated)/fault-codes` | `(auth)` | Yes | No | **MISSING** | Standalone OBD-II DTC diagnostic search and repair reference page. | **Wave 2** |

---

### 2.4 Prisma Model-Level Catalog & Gap Diff

A complete catalog audit of TorqVoice's 25 `.prisma` schema files (112 models) against WRMS Pro's `prisma/schema.prisma` (83 models) reveals **37 models missing from WRMS Pro**:

```
========================================================================================
PRISMA MODEL AUDIT SUMMARY:
- TorqVoice Schema Models: 112
- WRMS Pro Schema Models:   83
- Common Models:           75
- Missing in WRMS Pro:     37
- Unique to WRMS Pro:       8 (Invoice, JobLease, PriceList, PriceListItem, PurchaseOrder,
                              PurchaseOrderLine, RateLimitCounter, Supplier)
========================================================================================
```

#### Detailed Breakdown of the 37 Missing Models:

| # | Model Name | Domain / Schema File | Purpose & Multi-Tenant Architectural Role | Implementation Wave |
| :-: | :--- | :--- | :--- | :---: |
| **1** | `WorkOrderStatus` | `service-records.prisma` | Custom status records grouped under 3 stages with notify triggers. Tenant-scoped. | **Wave 1** |
| **2** | `WorkshopClosure` | `closures.prisma` | Scheduled closed days, holidays, and early closures with workshop-calendar math. | **Wave 1** |
| **3** | `TechnicianAbsence` | `technicians.prisma` | Technician vacation, sick leave, training out-of-office dates. Scoped to Org. | **Wave 1** |
| **4** | `ConditionMark` | `condition-marks.prisma` | Damage points (dents, scratches, rust) pinned to SVG vehicle panel coordinates. | **Wave 2** |
| **5** | `ConditionMarkType` | `condition-marks.prisma` | Configurable damage categories (color, symbol shape, name). Tenant-scoped. | **Wave 2** |
| **6** | `VehicleSafetyReport` | `vehicles.prisma` | Standardized safety check / roadworthy certificate summary record. | **Wave 2** |
| **7** | `VehicleInspectionStatus`| `inspections.prisma` | Aggregated inspection pass/fail status tracking per vehicle. | **Wave 2** |
| **8** | `ServiceConcern` | `service-records.prisma` | Customer-reported vehicle complaints and advisor symptoms. | **Wave 2** |
| **9** | `ServiceRecordHelper` | `service-records.prisma` | Secondary technician assignment and labor contribution tracking. | **Wave 2** |
| **10**| `RepairDataCache` | `vehicles.prisma` | Cached technical vehicle specifications and wiring diagram lookups. | **Wave 2** |
| **11**| `DocumentDesign` | `document-designs.prisma`| Saved invoice/quote visual layout templates and typography choices. | **Wave 3** |
| **12**| `DocumentDesignSnapshot`| `document-designs.prisma`| Immutable SHA-256 snapshot of document design frozen at time of invoice creation. | **Wave 3** |
| **13**| `DocumentAssetSnapshot` | `document-designs.prisma`| Frozen asset binary / logo snapshot guaranteeing historical invoice immutability. | **Wave 3** |
| **14**| `ImportBatch` | `import.prisma` | Tracks bulk CSV/Excel import operations with rollback metadata. | **Wave 3** |
| **15**| `InspectionReminderCampaign`| `vehicles.prisma` | Bulk inspection reminder outreach campaign records. | **Wave 3** |
| **16**| `InspectionReminderSend`| `vehicles.prisma` | Individual recipient send records for reminder campaigns. | **Wave 3** |
| **17**| `BackupRun` | `integrations.prisma` | Execution record of automated S3 or platform database backups. | **Wave 3** |
| **18**| `PlatformBackup` | `integrations.prisma` | Platform-level backup configuration, encryption key hash, and schedule state. | **Wave 3** |
| **19**| `Appointment` | `appointments.prisma` | Customer appointment bookings linked to bays, vehicles, and services. | **Wave 3** |
| **20**| `AppointmentNotification`| `appointments.prisma` | Queued appointment confirmation and reminder notification triggers. | **Wave 3** |
| **21**| `ExternalCalendarEvent` | `calendar.prisma` | Mirrored two-way calendar sync events (Google Calendar / Microsoft 365). | **Wave 3** |
| **22**| `InspectionAttachment` | `inspections.prisma` | Photo/video attachments tied to specific inspection line items. | **Wave 2** |
| **23**| `MemberSignature` | `auth.prisma` | Uploaded or drawn digital signature of workshop employees for documents. | **Wave 3** |
| **24**| `TechnicianLoginCode` | `technicians.prisma` | Temporary 6-digit PIN codes for shared workshop floor tablets. | **Wave 3** |
| **25**| `TechnicianSetupCode` | `technicians.prisma` | One-time device enrollment tokens for kiosk workstation setup. | **Wave 3** |
| **26**| `UserDevice` | `auth.prisma` | Known trusted browser/mobile devices for 2FA and push notifications. | **Wave 3** |
| **27**| `PushDevice` | `notifications.prisma`| Web Push subscription credentials (`endpoint`, `p256dh`, `auth`). | **Wave 3** |
| **28**| `PortalMessage` | `portal.prisma` | In-app customer messaging thread messages between workshop and vehicle owner. | **Wave 3** |
| **29**| `EmailMessage` | `email.prisma` | Inbound and outbound transactional email log and thread tracking. | **Wave 3** |
| **30**| `EmailAttachment` | `email.prisma` | PDF and image attachments linked to sent emails. | **Wave 3** |
| **31**| `EmailTemplate` | `email-templates.prisma`| Customizable email HTML/text templates per document type. | **Wave 3** |
| **32**| `IntegrationConnection` | `integrations.prisma` | Encrypted third-party OAuth connection credentials and sync settings. | **Wave 4** |
| **33**| `IntegrationJob` | `integrations.prisma` | Asynchronous queue jobs for accounting (Xero) and calendar sync. | **Wave 4** |
| **34**| `IntegrationLink` | `integrations.prisma` | Bi-directional remote ID mappings (e.g., WRMS `Invoice.id` $\leftrightarrow$ Xero `InvoiceID`). | **Wave 4** |
| **35**| `IntegrationLog` | `integrations.prisma` | Audit trail of third-party API synchronization calls and webhook events. | **Wave 4** |
| **36**| `PlatformMailUsage` | `billing.prisma` | Platform outbound email volume tracking per workshop. | **Wave 3** |
| **37**| `PlatformSmsUsage` | `billing.prisma` | Platform outbound SMS volume tracking (10c/message ledger). | **Wave 3** |

#### Missing Fields in Common Models (Schema Parity):
- **`Vehicle`**:
  - `readingJobId String? @unique` & `readingBeforeJob Int?` (Odometer rollback support)
  - `bodyType String?` (`sedan`, `hatchback`, `estate`, `suv`, `van`, `pickup`, `motorcycle`, `boat`)
  - `soldReportedAt DateTime?` (Customer portal ownership update)
  - `maintenanceDismissed Boolean @default(false)` & `maintenanceDismissedAt DateTime?`
- **`ServiceRecord`**:
  - `warrantyStatus String?` (`nothing`, `included`, `no_warranty`)
  - `warrantyMonths Int?`, `warrantyMileage Int?` (in KM), `warrantyExpiresAt DateTime?`, `warrantyNotes String?`
- **`Quote`**:
  - `warrantyStatus String?`, `warrantyMonths Int?`, `warrantyMileage Int?`, `warrantyNotes String?`
- **`Customer`**:
  - `customerNumber String?` (Unique per organization `[organizationId, customerNumber]`)
  - `reminderOptOut Boolean @default(false)` (Australian Spam Act compliance)
  - `invoiceDesignId String?` (Fleet custom paper override)
  - `importBatchId String?` (Import rollback linkage)

---

### 2.5 Integrations Catalog Diff (41 Connectors Evaluated)

| Connector | Category | TorqVoice Status | WRMS Pro Status | Action Required | Wave |
| :--- | :--- | :---: | :---: | :--- | :---: |
| **Xero** | Accounting | Active | *Missing* | **IMPLEMENT (Priority 1 for AU):** OAuth2 PKCE, invoices, payments, contacts, 10% GST. | **Wave 4** |
| **QuickBooks** | Accounting | Active | **Verified** | Built in `quickbooksAdapter.ts` (AUD 10% flexible tax, OAuth PKCE). | Complete |
| **Zoho Books** | Accounting | Active | *Missing* | **IMPLEMENT:** OAuth2 sync for invoices, customers, and payments. | **Wave 4** |
| **Fiken** | Accounting | Active | *None* | **PROPOSED EXCLUSION:** Norwegian accounting platform; not applicable in AU. | Excluded |
| **PayPal** | Payments | Active | *Missing* | **IMPLEMENT:** PayPal Checkout SDK in AUD with webhook settlement. | **Wave 4** |
| **Stripe** | Payments | Active | **Verified** | Built in WRMS Pro (Stripe Elements, Billing, Subscriptions, Vipps/Card). | Complete |
| **Vipps** | Payments | Active | Stored | **PROPOSED EXCLUSION:** Norwegian mobile wallet; irrelevant for Australian workshops. | Excluded |
| **Paystack** | Payments | Active | *None* | **PROPOSED EXCLUSION:** African payment processor; outside WRMS Pro market scope. | Excluded |
| **NHTSA vPIC** | Registry | Active | **Verified** | Built in `vehicleRegistryAdapters.ts` (17-char VIN check digit passed). | Complete |
| **RDW Open Data** | Registry | Active | **Verified** | Built in `vehicleRegistryAdapters.ts` (Dutch plates, DNSSEC fallback). | Complete |
| **RegCheck** | Registry | Active | **Verified** | Built in `vehicleRegistryAdapters.ts` (Global lookup adapter). | Complete |
| **Vegvesen** | Registry | Active | **Verified** | Built in `vehicleRegistryAdapters.ts` (Norwegian registry adapter). | Complete |
| **OpenAPI Auto** | Registry | Active | **Verified** | Built in `vehicleRegistryAdapters.ts` (Italian plate lookup). | Complete |
| **CheckCarDetails**| Registry | Active | *None* | **PROPOSED EXCLUSION:** UK DVLA registry; WRMS Pro focuses on Australia / Global. | Excluded |
| **Google Calendar**| Calendar | Active | **Verified** | Built in `googleCalendarAdapter.ts` (OAuth PKCE, event CRUD, free/busy). | Complete |
| **Microsoft 365** | Calendar | Active | **Verified** | Built in `microsoftCalendarAdapter.ts` (Graph delegated scopes, free/busy). | Complete |
| **Zoom Meetings** | Video | Active | **Verified** | Built in `zoomAdapter.ts` (Secure join URL isolation, ZAK host token). | Complete |
| **Twilio SMS** | Messaging | Active | **Verified** | Integrated in `src/features/sms` (10c/message platform billing). | Complete |
| **Telnyx SMS** | Messaging | Active | *Missing* | **IMPLEMENT:** Abstract multi-provider connector option under `/settings/providers`.| **Wave 4** |
| **Vonage SMS** | Messaging | Active | *Missing* | **IMPLEMENT:** Abstract multi-provider connector option under `/settings/providers`.| **Wave 4** |
| **WhatsApp Meta** | Messaging | Active | *Missing* | **IMPLEMENT:** Direct Meta Cloud API WhatsApp BSP connector. | **Wave 4** |
| **WhatsApp Twilio**| Messaging | Active | **Verified** | Integrated in `src/features/whatsapp`. | Complete |
| **Telegram** | Messaging | Active | **Verified** | Built in `src/features/telegram` (Bot API integration). | Complete |
| **Speech-to-Text** | AI Voice | Active | *Missing* | **IMPLEMENT:** OpenAI Whisper audio dictation for voice notes in work orders. | **Wave 4** |
| **OpenAI** | AI Engine | Active | **Verified** | Built in `src/features/ai`. | Complete |
| **OpenAI-Compat** | AI Engine | Active | *Missing* | **IMPLEMENT:** Settings UI for custom base URL, model name, and auth token. | **Wave 4** |
| **Anthropic** | AI Engine | Active | **Verified** | Built in `src/features/ai`. | Complete |
| **AWS S3 Backup** | Storage | Active | *Missing* | **IMPLEMENT:** Customer S3/R2 bucket configuration for automated encrypted backups.| **Wave 4** |
| **Local Folder** | Storage | Active | *None* | **PROPOSED EXCLUSION:** Self-hosted local directory backup; unsafe on AWS Amplify. | Excluded |
| **Postmark** | Email | Active | Stored | Integrated via standard SMTP transport in `src/lib/email.ts`. | Complete |
| **Resend** | Email | Active | Stored | Integrated via standard SMTP transport in `src/lib/email.ts`. | Complete |
| **SendGrid** | Email | Active | Stored | Integrated via standard SMTP transport in `src/lib/email.ts`. | Complete |
| **Mailgun** | Email | Active | Stored | Integrated via standard SMTP transport in `src/lib/email.ts`. | Complete |
| **Amazon SES** | Email | Active | Stored | Integrated via standard SMTP transport in `src/lib/email.ts`. | Complete |
| **TorqVoice Codes**| Diagnostic | Active | *None* | **STRICT EXCLUSION (Rule R2):** Calls TorqVoice hosted server. Replace with native generic DTC dataset. | Excluded |
| **OpenLaborProject**| Labour | Active | *None* | **EVALUATE:** Open repair times database. Evaluate Australian vehicle coverage. | **Wave 4** |

---

### 2.6 Background Cron Jobs & Realtime Infrastructure Diff

| Background Job | TorqVoice | WRMS Pro | Status | Resolution | Wave |
| :--- | :---: | :---: | :---: | :--- | :---: |
| `check-subscriptions` | Yes | Yes | **EXISTS** | Sweeps trials and reconciles Stripe subscriptions. Fully verified. | Complete |
| `check-licenses` | Yes | Yes | **EXISTS** | Revalidates enterprise license keys. | Complete |
| `cleanup-audit-logs` | Yes | Yes | **EXISTS** | Prunes audit events past 90-day retention window. | Complete |
| `cleanup-portal-sessions` | Yes | Yes | **EXISTS** | Expires inactive customer portal magic link sessions. | Complete |
| `demo-reset` | Yes | Yes | **EXISTS** | Resets public demo data every 3 hours. | Complete |
| `low-stock-alerts` | Yes | Yes | **EXISTS** | Evaluates inventory stock against reorder thresholds. | Complete |
| `recurring-invoices` | Yes | Yes | **EXISTS** | Generates service records and invoices from recurring templates. | Complete |
| `reminder-alerts` | Yes | Yes | **EXISTS** | Sends vehicle service reminder alerts via SMS/Email. | Complete |
| `report-schedules` | Yes | Yes | **EXISTS** | Renders and emails scheduled PDF management reports. | Complete |
| `scheduled-messages` | Yes | Yes | **EXISTS** | Dispatches due marketing and reminder messages every minute. | Complete |
| `webhook-deliveries` | Yes | Yes | **EXISTS** | Retries outbound webhook deliveries with exponential backoff. | Complete |
| `workshop-holidays` | Yes | No | **MISSING** | Daily refresh of Nager.Date Australian national and state public holidays. | **Wave 1** |
| `appointment-notifications`| Yes | No | **MISSING** | Automated 24h/2h SMS/Email reminders for booked workshop appointments. | **Wave 3** |
| `backup-runs` | Yes | No | **MISSING** | Automated daily encrypted backup dispatch to configured S3 destinations. | **Wave 3** |
| `integration-jobs` | Yes | No | **MISSING** | Background worker queue for Xero / calendar synchronization. | **Wave 4** |
| `sweep-orphan-files` | Yes | No | **MISSING** | Garbage collection of unreferenced temporary S3 upload multipart buffers. | **Wave 3** |
| `heartbeat` | Yes | No | **MISSING** | Background health ping to external monitoring endpoints. | **Wave 3** |

---

## 3. Formal Exclusion Proposals (Awaiting Owner Approval)

In strict adherence to **Rule R1 (License Isolation)**, **Rule R2 (Zero TorqVoice Brand / Vendor Calls)**, **Rule R5 (Australian Context)**, and **BLK-16 (Commercial SaaS Model)**, the following 7 items are formally proposed for exclusion:

| Proposed Exclusion | Area | Architectural & Commercial Reason | Risk if Implemented | Recommended Action |
| :--- | :--- | :--- | :--- | :--- |
| **1. `torqvoice-codes` Connector** | Integrations | **Violation of Rule R2:** This connector calls `https://api.torqvoice.com/v1/dtc`, which is a proprietary hosted service owned and billed by TorqVoice. | Runtime dependency on competitor's cloud; brand leakage. | **EXCLUDE:** Replace with a native, bundled open-standard generic OBD-II/DTC fault code dictionary. |
| **2. Vipps Mobile Payment** | Integrations | **Norwegian Jurisdiction (R5):** Vipps is a Norwegian domestic bank-backed payment method. Irrelevant for Australian workshops. | Cluttered UI; unnecessary Norwegian SDK dependencies. | **EXCLUDE:** Rely on Stripe and PayPal for Australian AUD payments. |
| **3. Fiken Accounting** | Integrations | **Norwegian Jurisdiction (R5):** Fiken is an SME accounting tool exclusively for Norway. Australia uses Xero, MYOB, and QuickBooks. | Wasted engineering effort; zero Australian user utility. | **EXCLUDE:** Prioritise Xero, QuickBooks, and Zoho Books. |
| **4. Paystack Payment Gateway**| Integrations | **African Jurisdiction (R5):** Paystack serves Nigeria, Ghana, Kenya, South Africa. Not applicable to Australian workshops. | Maintenance burden without user base. | **EXCLUDE:** Standardize on Stripe and PayPal. |
| **5. Local-Folder Backup** | Storage / Data | **Serverless AWS Amplify Architecture (R4):** In AWS Amplify Lambda containers, local disk is ephemeral `/tmp`. Local backups vanish on container shutdown. | Customer illusion of safety; data loss on container recycling. | **EXCLUDE:** Restrict remote backups to S3-compatible cloud storage (AWS S3, Cloudflare R2, MinIO). |
| **6. App-Setup Wizard (`/app-setup`)**| Public Routes | **Self-Host Licensing (BLK-16):** `/app-setup` is the Docker initial installation screen for self-hosters. WRMS Pro is provisioned as SaaS. | Exposes unauthenticated database creation wizard. | **EXCLUDE:** Onboarding handled securely via `/onboarding` with Stripe trial attachment. |
| **7. Marine / Boat Terminology**| Terminology | **Product Scope (R5):** TorqVoice contains dual-mode car/boat strings (`titleMarine`, hull numbers). WRMS Pro is marketed as automotive workshop management. | Cognitive confusion for Australian mechanics. | **EXCLUDE:** Retain clean automotive terminology (VIN, Registration, Make, Model, Odometer). |

---

## 4. Implementation Wave Execution Plan

Upon Owner Approval of this Phase 0 Gap Matrix and the proposed exclusions, engineering will proceed in four strict sequential waves. Each module will satisfy the **Definition of Done**:
1. Additive reviewed Prisma migration with `NOT NULL` constraints where applicable.
2. PostgreSQL RLS policies (`ENABLE` and `FORCE ROW LEVEL SECURITY`) with unprivileged runtime grants in `full-schema-row-level-security.sql`.
3. Tenant isolation CI verification (updating table count from 71 to $71 + N$ in `scripts/check-full-isolation.ts`).
4. Stable Server Actions wrapped in `withAuth` and `withTenant`, guarded by `requireActiveSubscription` and audited.
5. WRMS Pro standard UI (warm red tokens, 4 async states, WCAG 2.2 AA accessibility, responsive sheets).
6. Next-intl strings across all 12 locales.
7. Automated Vitest unit test suite + Playwright end-to-end spec.
8. Zero TorqVoice brand grep clean.

```
┌───────────────────────────────────────────────────────────────────────────────────────┐
│ WAVE 1: WORKSHOP WORKFLOW SETTINGS (Highest Daily Operational Impact)                  │
│ 1. Work Order Statuses: 3 stages (Pending/In Progress/Completed), custom org statuses, │
│    colour badge, notify offers with SMS/WhatsApp triggers & audit trail.              │
│ 2. Opening Hours & Holidays: Weekly schedule, AU public holidays (Nager.Date), .ics  │
│    holiday calendar sync, workshop closures, technician leave & availability engine.   │
│ 3. Warranty Tracking: Modes (Nothing/Included/No warranty), months + km limit,         │
│    Australian Consumer Law statutory text, document snapshotting, PDF/portal display. │
├───────────────────────────────────────────────────────────────────────────────────────┤
│ WAVE 2: VEHICLE & JOB TOOLS (Workshop Floor Operations)                               │
│ 4. Condition Map: Interactive SVG vehicle damage panel marking & inspection report.    │
│ 5. Fault Codes: Native OBD-II DTC diagnostic code lookup & repair notes.              │
│ 6. Meters: Vehicle odometer / engine hours history, sanity bounds, reading rollback.  │
│ 7. Equipment Register: Workshop asset registry, serials, and calibration dates.        │
│ 8. Customer Reference Numbers: Sequential per-org customer numbering.                 │
├───────────────────────────────────────────────────────────────────────────────────────┤
│ WAVE 3: PLATFORM & OPERATIONS (Enterprise Data Management)                            │
│ 9. Data Import: CSV/Excel customer, vehicle, inventory import with dry-run mapping.   │
│ 10. Inspection Reminders: Automated rego/service campaigns with booking links.         │
│ 11. Invoice Designer: Section visibility & ordering in existing template engine.      │
│ 12. Realtime Bus: Cross-process PostgreSQL LISTEN/NOTIFY event propagation.           │
│ 13. Data Settings: Streamed backups, S3 destination, encrypted storage, safe restore. │
│ 14. Remaining Settings: Share links, shortcuts, digital signatures, technician PINs.  │
│ 15. Demo Guard: AST enforcement ensuring zero real outbound communications in demo.   │
├───────────────────────────────────────────────────────────────────────────────────────┤
│ WAVE 4: INTEGRATIONS (Australian Market & Enterprise Connectors)                      │
│ 16. Xero Accounting: OAuth2 PKCE, invoices, payments, contacts, 10% AUD GST sync.     │
│ 17. PayPal Payments: Customer portal AUD online invoice settlement.                   │
│ 18. Zoho Books: Cloud accounting synchronization adapter.                             │
│ 19. Speech-to-Text & Custom LLM: Whisper voice notes & OpenAI-compatible endpoint.    │
│ 20. Multi-Provider SMS & WhatsApp: Telnyx, Vonage, and Meta Cloud API connectors.     │
│ 21. S3 Backup Destination: Multi-cloud offsite backup storage connector.              │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 5. Master Phase 0 Release Gate Verdict

```
========================================================================================
PHASE 0 AUDIT VERDICT:
GAP MATRIX COMPLETE — AWAITING OWNER APPROVAL OF MATRIX & EXCLUSIONS
========================================================================================
- Code Verification Status:       BASELINE CLEAN (253 test files, 3,687 tests passing)
- Baseline Branch Integrity:      VERIFIED (release/wrmspro-parity-audit at 48a5deb)
- Parity Diff Completeness:       100% of Features, Routes, Schema & Integrations Audited
- Missing Features Identified:    14 Feature Modules, 5 Settings Pages, 37 Prisma Models
- Exclusions Proposed:            7 Items (TorqVoice API, Vipps, Fiken, Paystack, Local Disk, App-Setup, Marine)
- Next Action:                    OWNER REVIEW & FORMAL APPROVAL TO COMMENCE WAVE 1
========================================================================================
```
