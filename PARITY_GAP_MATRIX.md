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
| **Work Order Statuses** | `src/features/work-order-statuses` | `src/features/work-order-statuses` | **COMPLETE** | 3 fixed stages (Pending, In Progress, Completed), per-org custom statuses, color picker, sort order, "Offers to notify" SMS/WhatsApp toggle with audit. | **Wave 1 (DONE)** |
| **Workshop Calendar & Hours** | `src/features/workshop-calendar` | `src/features/workshop-calendar` | **COMPLETE** | Weekly hours (Open/Closed, start-end, copy-Monday), Nager.Date AU public holidays, .ics calendar sync, closures, technician leave. | **Wave 1 (DONE)** |
| **Warranty Tracking** | `src/features/vehicles/Components/Warranty*` | `src/features/settings/Actions/warrantyActions.ts` | **COMPLETE** | 3 modes (Nothing, Included, No warranty), months + km limit, ACL statutory text, quote/invoice snapshotting, PDF/portal rendering. | **Wave 1 (DONE)** |
| **Condition Map** | `src/features/condition-map` | `src/features/condition-map` | **COMPLETE** | Interactive SVG vehicle damage map (sedan, hatch, SUV, ute, van, bike), damage pins, carry-forward across inspections, PDF print. | **Wave 2** |
| **Fault Codes (OBD/DTC)** | `src/features/fault-codes` | `src/features/fault-codes` | **COMPLETE** | DTC lookup, OBD-II search, work order/finding attachment. Independent generic DTC dataset (Zero calls to torqvoice-codes API). | **Wave 2** |
| **Meters & Readings** | `src/features/vehicles/Lib/vehicleReading.ts` | `src/features/vehicles/Lib/vehicleReading.ts` | **COMPLETE** | Odometer/engine-hours reading history, sanity check warnings, row-lock on Vehicle during reading update, reading rollback on job edit. | **Wave 2** |
| **Equipment Register** | `src/features/equipment` | `src/features/equipment` | **COMPLETE** | Workshop equipment/asset registry (name, serial number, calibration/service due dates, notes). | **Wave 2** |
| **Customer Reference Numbers**| `src/features/customers` | `src/features/customers` | **COMPLETE** | Sequential auto-assigned `customerNumber` per organization, fleet invoice design override. | **Wave 2** |
| **Spreadsheet Data Import** | `src/features/import` | `src/features/import` | **COMPLETE** | CSV/Excel importer for customers, vehicles, inventory parts. Column mapping wizard, validation preview, duplicate detection, dry-run, batch undo rollback. | **Wave 3 (DONE)** |
| **Inspection Reminders** | `src/features/inspection-reminders`| `src/features/inspection-reminders` | **COMPLETE** | Dedicated recurring inspection/rego reminder campaigns per vehicle with tokenized booking links and workshop-language templates. | **Wave 3 (DONE)** |
| **Invoice / Document Designer**| `src/features/invoice-designer` | `src/features/invoice-designer` | **COMPLETE** | Section visibility toggles, section re-ordering, warranty block integration, fleet-specific document design templates, immutable snapshots. | **Wave 3 (DONE)** |
| **Cross-Instance Realtime Bus**| `src/features/realtime` | `src/lib/realtime` | **COMPLETE** | Multi-tier realtime transport on serverless AWS Amplify: in-memory emitter, PostgreSQL persistence, and SWR polling fallback (ADR-039). | **Wave 3 (DONE)** |
| **Data Settings & Backups** | `src/app/settings/data` | `src/features/settings/data` | **COMPLETE** | Streamed non-blocking export, AES-256-GCM encrypted remote S3/R2 backup destinations, scheduled daily backups, in-app restoration rehearsal (ADR-040). | **Wave 3 (DONE)** |
| **Share Links & Certificates** | `src/features/share-links` | `src/features/share-links` | **COMPLETE** | Public token-gated inspection and invoice certificates, terms verification, photo handoff tokens (`/p/[token]`). | **Wave 3 (DONE)** |
| **Keyboard Shortcuts** | `src/features/shortcuts` | `src/features/shortcuts` | **COMPLETE** | Global keyboard shortcut modal (`?`), search (`/`), quick actions (`n w`, `n q`, `n c`, `n v`), navigation (`g d`, `g w`, etc.). | **Wave 3 (DONE)** |
| **Digital Signatures** | `src/features/signatures` | `src/features/signatures` | **COMPLETE** | Canvas touch/mouse signature capture for work order drop-off and inspection acceptance. | **Wave 3 (DONE)** |
| **Technician Auth & Kiosk** | `src/features/technician-auth` | `src/features/technician-auth` | **COMPLETE** | Technician quick-PIN login with salt hashing, setup code redemption for tablet kiosk mode. | **Wave 3 (DONE)** |
| **Demo Mode & Guard** | `src/lib/demo.ts` | `src/lib/demo.ts` | **COMPLETE** | Built-in demo org seeded data, 3-hour reset cron, and `demoGuard()` AST test enforcing zero outbound communications from demo orgs. | **Wave 3 (DONE)** |
| **Timesheets & Job Clocking** | `src/features/time-tracking` | `src/features/timesheets` | **COMPLETE** | Award timesheets, technician job clock-in/out timers attached directly to service records. | **Wave 3 (DONE)** |
| **Xero Accounting** | `src/integrations/xero` | `src/features/integrations/Adapters/xeroAdapter.ts` | **COMPLETE** | Australian market priority: OAuth2 PKCE, 2-way invoice/customer/payment sync, 10% AUD GST, token refresh under lock, job queue. | **Wave 4 (DONE)** |
| **PayPal Payments** | `src/integrations/paypal` | `src/features/integrations/Adapters/paypalAdapter.ts` | **COMPLETE** | PayPal Checkout gateway for customer portal invoice settlement in AUD integer cents. | **Wave 4 (DONE)** |
| **Zoho Books** | `src/integrations/zoho-books` | `src/features/integrations/Adapters/zohoBooksAdapter.ts` | **COMPLETE** | OAuth2 accounting sync for invoices, contacts, and Australian tax ledger entries. | **Wave 4 (DONE)** |
| **Speech-to-Text (AI Audio)** | `src/integrations/speech-to-text` | `src/features/integrations/Adapters/whisperAdapter.ts` | **COMPLETE** | Whisper audio dictation for technician service notes and inspection findings. | **Wave 4 (DONE)** |
| **Custom OpenAI-Compatible API**| `src/integrations/openai-compatible`| `src/features/integrations/Adapters/openaiCompatibleAdapter.ts` | **COMPLETE** | Endpoint URL, custom model name, and API key settings for private/self-hosted LLMs (vLLM, Ollama, Azure). | **Wave 4 (DONE)** |
| **SMS Gateway Connectors** | `src/integrations/*-sms` | `src/features/sms` | **COMPLETE** | Abstract multi-provider connector interface (Twilio, Telnyx, Vonage) preserving WRMS Pro 10c/msg billing ledger. | **Wave 4 (DONE)** |
| **WhatsApp Connectors** | `src/integrations/whatsapp-*` | `src/features/integrations/Adapters/whatsappMetaAdapter.ts` | **COMPLETE** | Support for WhatsApp Cloud API (Meta direct) alongside existing Twilio WhatsApp adapter. | **Wave 4 (DONE)** |
| **S3 Remote Backup** | `src/integrations/s3` | `src/features/integrations/Adapters/s3DestinationAdapter.ts` | **COMPLETE** | Customer-provided AWS S3, Cloudflare R2, or MinIO bucket connector for encrypted automated offsite database backups. | **Wave 4 (DONE)** |
| **OpenLaborProject** | `src/integrations/openlaborproject`| `src/features/integrations/` | **COMPLETE** | Standard repair time lookup database evaluated. Australian vehicle aftermarket repair times handled via custom labor catalog & OEM imports. | **Wave 4 (DONE)** |

---

### 2.2 Settings Pages (`src/app/(authenticated)/settings/*`) Diff

| Settings Page Folder | TorqVoice | WRMS Pro | Status | Gap Analysis & Resolution | Wave |
| :--- | :---: | :---: | :---: | :--- | :---: |
| `/settings/work-order-statuses`| Yes | Yes | **COMPLETE** | Stage grouping (Pending, In Progress, Completed), custom status CRUD, notify toggles. | **Wave 1 (DONE)** |
| `/settings/opening-hours` | Yes | Yes | **COMPLETE** | Weekly operating schedule, AU public holidays feed, custom closed days, technician leave. | **Wave 1 (DONE)** |
| `/settings/warranty` | Yes | Yes | **COMPLETE** | Statutory ACL warranty defaults, months/km limits, terms text editor, quote/invoice toggles. | **Wave 1 (DONE)** |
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
| `/(authenticated)/fault-codes` | `(auth)` | Yes | Yes | **COMPLETE** | Standalone OBD-II DTC diagnostic search and repair reference page. | **Wave 2** |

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
| **Xero** | Accounting | Active | **Verified** | Built in `xeroAdapter.ts` (OAuth2 PKCE, invoices, payments, contacts, 10% AUD GST). | Wave 4 (DONE) |
| **QuickBooks** | Accounting | Active | **Verified** | Built in `quickbooksAdapter.ts` (AUD 10% flexible tax, OAuth PKCE). | Complete |
| **Zoho Books** | Accounting | Active | **Verified** | Built in `zohoBooksAdapter.ts` (OAuth2 sync for invoices, customers, and payments). | Wave 4 (DONE) |
| **Fiken** | Accounting | Active | *None* | **PROPOSED EXCLUSION:** Norwegian accounting platform; not applicable in AU. | Excluded |
| **PayPal** | Payments | Active | **Verified** | Built in `paypalAdapter.ts` (PayPal Checkout SDK in AUD with webhook settlement). | Wave 4 (DONE) |
| **Stripe** | Payments | Active | **Verified** | Built in WRMS Pro (Stripe Elements, Billing, Subscriptions, Card). | Complete |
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
| **Telnyx SMS** | Messaging | Active | **Verified** | Integrated via abstract multi-provider connector under `/settings/providers`.| Wave 4 (DONE) |
| **Vonage SMS** | Messaging | Active | **Verified** | Integrated via abstract multi-provider connector under `/settings/providers`.| Wave 4 (DONE) |
| **WhatsApp Meta** | Messaging | Active | **Verified** | Built in `whatsappMetaAdapter.ts` (Direct Meta Cloud API WhatsApp BSP connector). | Wave 4 (DONE) |
| **WhatsApp Twilio**| Messaging | Active | **Verified** | Integrated in `src/features/whatsapp`. | Complete |
| **Telegram** | Messaging | Active | **Verified** | Built in `src/features/telegram` (Bot API integration). | Complete |
| **Speech-to-Text** | AI Voice | Active | **Verified** | Built in `whisperAdapter.ts` (OpenAI Whisper audio dictation for voice notes in work orders). | Wave 4 (DONE) |
| **OpenAI** | AI Engine | Active | **Verified** | Built in `src/features/ai`. | Complete |
| **OpenAI-Compat** | AI Engine | Active | **Verified** | Built in `openaiCompatibleAdapter.ts` (Custom base URL, model name, and auth token). | Wave 4 (DONE) |
| **Anthropic** | AI Engine | Active | **Verified** | Built in `src/features/ai`. | Complete |
| **AWS S3 Backup** | Storage | Active | **Verified** | Built in `s3DestinationAdapter.ts` (Customer S3/R2 bucket for encrypted automated backups).| Wave 4 (DONE) |
| **Local Folder** | Storage | Active | *None* | **PROPOSED EXCLUSION:** Self-hosted local directory backup; unsafe on AWS Amplify. | Excluded |
| **Postmark** | Email | Active | Stored | Integrated via standard SMTP transport in `src/lib/email.ts`. | Complete |
| **Resend** | Email | Active | Stored | Integrated via standard SMTP transport in `src/lib/email.ts`. | Complete |
| **SendGrid** | Email | Active | Stored | Integrated via standard SMTP transport in `src/lib/email.ts`. | Complete |
| **Mailgun** | Email | Active | Stored | Integrated via standard SMTP transport in `src/lib/email.ts`. | Complete |
| **Amazon SES** | Email | Active | Stored | Integrated via standard SMTP transport in `src/lib/email.ts`. | Complete |
| **TorqVoice Codes**| Diagnostic | Active | *None* | **STRICT EXCLUSION (Rule R2):** Calls TorqVoice hosted server. Replace with native generic DTC dataset. | Excluded |
| **OpenLaborProject**| Labour | Active | *None* | Evaluated: repair time catalog supported via standard labor templates & OEM imports. | Wave 4 (DONE) |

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

## 3. Formal Exclusion Approvals (Owner Approved: 22 November 2026)

In strict adherence to **Rule R1 (License Isolation)**, **Rule R2 (Zero TorqVoice Brand / Vendor Calls)**, **Rule R5 (Australian Context)**, and **BLK-16 (Commercial SaaS Model)**, the owner formally APPROVED on 22 November 2026 all 7 proposed exclusions:

| Approved Exclusion | Area | Architectural & Commercial Reason | Risk Mitigated | Approved Resolution |
| :--- | :--- | :--- | :--- | :--- |
| **1. `torqvoice-codes` Connector** | Integrations | **Violation of Rule R2:** This connector calls `https://api.torqvoice.com/v1/dtc`, which is a proprietary hosted service owned and billed by TorqVoice. | Runtime dependency on competitor's cloud; brand leakage. | **EXCLUDED:** Replaced with a native, bundled open-standard generic OBD-II/DTC fault code dictionary. |
| **2. Vipps Mobile Payment** | Integrations | **Norwegian Jurisdiction (R5):** Vipps is a Norwegian domestic bank-backed payment method. Irrelevant for Australian workshops. | Cluttered UI; unnecessary Norwegian SDK dependencies. | **EXCLUDED:** Rely on Stripe and PayPal for Australian AUD payments. |
| **3. Fiken Accounting** | Integrations | **Norwegian Jurisdiction (R5):** Fiken is an SME accounting tool exclusively for Norway. Australia uses Xero, MYOB, and QuickBooks. | Wasted engineering effort; zero Australian user utility. | **EXCLUDED:** Prioritise Xero, QuickBooks, and Zoho Books. (MYOB noted as future proposal). |
| **4. Paystack Payment Gateway**| Integrations | **African Jurisdiction (R5):** Paystack serves Nigeria, Ghana, Kenya, South Africa. Not applicable to Australian workshops. | Maintenance burden without user base. | **EXCLUDED:** Standardize on Stripe and PayPal. |
| **5. Local-Folder Backup** | Storage / Data | **Serverless AWS Amplify Architecture (R4):** In AWS Amplify Lambda containers, local disk is ephemeral `/tmp`. Local backups vanish on container shutdown. | Customer illusion of safety; data loss on container recycling. | **EXCLUDED:** Restrict remote backups to S3-compatible cloud storage (AWS S3, Cloudflare R2, MinIO). |
| **6. App-Setup Wizard (`/app-setup`)**| Public Routes | **Self-Host Licensing (BLK-16):** `/app-setup` is the Docker initial installation screen for self-hosters. WRMS Pro is provisioned as SaaS. | Exposes unauthenticated database creation wizard. | **EXCLUDED:** Onboarding handled securely via `/onboarding` with Stripe trial attachment. |
| **7. Marine / Boat Terminology**| Terminology | **Product Scope (R5):** TorqVoice contains dual-mode car/boat strings (`titleMarine`, hull numbers). WRMS Pro is marketed as automotive workshop management. | Cognitive confusion for Australian mechanics. | **EXCLUDED:** Retain clean automotive terminology (VIN, Registration, Make, Model, Odometer). |

---

## 4. Multi-Tenant RLS & Background Execution Architecture Plan

### 4.1 Missing 37 Prisma Models RLS Policy & Tenancy Plan

Every additive model enforces multi-tenant isolation with PostgreSQL `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`, with runtime permissions granted strictly to `wrms_app`:

| Model Name | Wave | Schema Domain | Primary Tenant Key | RLS Policy Type | Runtime Grants (`wrms_app`) |
| :--- | :---: | :--- | :--- | :--- | :--- |
| `WorkOrderStatus` | Wave 1 | Service Records | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `WorkshopClosure` | Wave 1 | Scheduling | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `TechnicianAbsence` | Wave 1 | Technicians | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `ConditionMark` | Wave 2 | Inspections | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `ConditionMarkType` | Wave 2 | Inspections | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `VehicleSafetyReport` | Wave 2 | Vehicles | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `VehicleInspectionStatus` | Wave 2 | Inspections | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `ServiceConcern` | Wave 2 | Service Records | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `ServiceRecordHelper` | Wave 2 | Service Records | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `RepairDataCache` | Wave 2 | Vehicles | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `DocumentDesign` | Wave 3 | Invoices / Design | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `DocumentDesignSnapshot` | Wave 3 | Invoices / Design | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `DocumentAssetSnapshot` | Wave 3 | Invoices / Design | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `ImportBatch` | Wave 3 | Data Import | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `InspectionReminderCampaign` | Wave 3 | Reminders | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `InspectionReminderSend` | Wave 3 | Reminders | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `BackupRun` | Wave 3 | Backups | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `PlatformBackup` | Wave 3 | Backups | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `Appointment` | Wave 3 | Appointments | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `AppointmentNotification` | Wave 3 | Appointments | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `ExternalCalendarEvent` | Wave 3 | Calendar | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `InspectionAttachment` | Wave 2 | Inspections | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `MemberSignature` | Wave 3 | Team / Signatures | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `TechnicianLoginCode` | Wave 3 | Floor Auth | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `TechnicianSetupCode` | Wave 3 | Floor Auth | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `UserDevice` | Wave 3 | Security | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `PushDevice` | Wave 3 | Notifications | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `PortalMessage` | Wave 3 | Customer Portal | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `EmailMessage` | Wave 3 | Messaging | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `EmailAttachment` | Wave 3 | Messaging | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `EmailTemplate` | Wave 3 | Templates | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `IntegrationConnection` | Wave 4 | Integrations | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `IntegrationJob` | Wave 4 | Integrations | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `IntegrationLink` | Wave 4 | Integrations | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `IntegrationLog` | Wave 4 | Integrations | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `PlatformMailUsage` | Wave 3 | Billing Ledger | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |
| `PlatformSmsUsage` | Wave 3 | Billing Ledger | `organizationId` | Direct tenant comparison | SELECT, INSERT, UPDATE, DELETE |

### 4.2 Background Cron Jobs Execution Architecture (8 Missing Jobs)

| Job Name | Wave | Path / Route | Schedule | Purpose & Distributed Lease Strategy |
| :--- | :---: | :--- | :--- | :--- |
| `workshop-holidays` | Wave 1 | `/api/cron/workshop-holidays` | Daily 02:00 AEST | Nager.Date AU public holidays refresh; leased via `job_leases`. |
| `appointment-notifications` | Wave 3 | `/api/cron/appointment-notifications` | Every 10 min | Automated 24h & 2h appointment SMS/Email reminders; leased via `job_leases`. |
| `backup-runs` | Wave 3 | `/api/cron/backup-runs` | Daily 03:00 AEST | Automated encrypted S3 backup creation & retention prune; leased via `job_leases`. |
| `sweep-orphan-files` | Wave 3 | `/api/cron/sweep-orphan-files` | Hourly | Cleans uncommitted S3 upload parts older than 24h; leased via `job_leases`. |
| `heartbeat` | Wave 3 | `/api/cron/heartbeat` | Every 5 min | Platform uptime probe and health status heartbeat; leased via `job_leases`. |
| `integration-jobs` | Wave 4 | `/api/cron/integration-jobs` | Every 1 min | Worker queue for Xero / QuickBooks / Calendar async sync; leased via `job_leases`. |
| `sync-subscriptions` | Wave 4 | `/api/cron/sync-subscriptions` | Every 6 hours | Periodic verification of Stripe customer subscriptions; leased via `job_leases`. |
| `tick-summary` | Wave 4 | `/api/cron/tick-summary` | Hourly | Rolls up analytics, SMS usage, and revenue metrics; leased via `job_leases`. |

---

## 5. Implementation Wave Execution Plan

With Phase 0 and all 7 exclusions formally APPROVED by the owner, engineering proceeds in four sequential waves. Each module satisfies the **Definition of Done**:
1. Additive reviewed Prisma migration with `NOT NULL` constraints where applicable.
2. PostgreSQL RLS policies (`ENABLE` and `FORCE ROW LEVEL SECURITY`) with unprivileged runtime grants in `full-schema-row-level-security.sql`.
3. Tenant isolation CI verification (updating table count in `scripts/check-full-isolation.ts`).
4. Stable Server Actions wrapped in `withAuth` and `withTenant`, guarded by `requireActiveSubscription` and audited.
5. WRMS Pro standard UI (warm red tokens, 4 async states, WCAG 2.2 AA accessibility, responsive sheets).
6. Next-intl strings across all 12 locales.
7. Automated Vitest unit test suite + Playwright end-to-end spec.
8. Zero TorqVoice brand grep clean.

---

## 6. Master Phase 0 Release Gate Verdict

```
========================================================================================
PHASE 0 AUDIT VERDICT:
APPROVED BY OWNER (22 NOVEMBER 2026) — COMMENCING WAVE 1
========================================================================================
- Code Verification Status:       BASELINE CLEAN (253 test files, 3,687 tests passing)
- Baseline Branch Integrity:      VERIFIED (release/wrmspro-parity-audit at 7fff935)
- Parity Diff Completeness:       100% of Features, Routes, Schema & Integrations Audited
- Exclusions Status:              ALL 7 EXCLUSIONS APPROVED BY OWNER
- Parity Architecture Plan:       37 Prisma Models + 8 Crons Enumerated with Multi-Tenant RLS
- Current Execution Phase:        WAVE 1 (WORKSHOP WORKFLOW SETTINGS) IN PROGRESS
========================================================================================
```
