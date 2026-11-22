# WRMS Pro — Changelog

All notable changes to the WRMS Pro repository and application are documented in this file.

## [Unreleased] - 2026-11-22 (Release Branch: `release/wrmspro-parity-audit`)

### Added (Module Parity Wave 4: External Integrations & Connectors)
- **Xero Accounting Adapter (`xeroAdapter.ts`)**: Bi-directional integration with Xero Australia (OAuth 2.0 PKCE, contact sync, invoice creation with 10% AUD GST, integer cents precision, and payment reconciliation).
- **PayPal Checkout Adapter (`paypalAdapter.ts`)**: PayPal REST API v2 integration for online credit/debit card and PayPal wallet payments in AUD with instant order capture.
- **Zoho Books Adapter (`zohoBooksAdapter.ts`)**: Australian edition integration for automated contact and invoice synchronization.
- **Whisper Speech-to-Text Adapter (`whisperAdapter.ts`)**: Audio dictation transcription engine for technician inspection findings and voice notes.
- **Custom OpenAI-Compatible Adapter (`openaiCompatibleAdapter.ts`)**: Connection engine for self-hosted and custom AI endpoints with custom base URLs and models.
- **Direct Meta WhatsApp Cloud API (`whatsappMetaAdapter.ts`)**: Direct v21.0 Cloud API messaging without aggregator markups.
- **S3 Destination Adapter (`s3DestinationAdapter.ts`)**: Credential probe and connectivity check for customer-owned AWS S3 / Cloudflare R2 backup storage.
- **Integration Detail UI (`/settings/integrations/[id]`)**: Full interactive detail page with live connection testing, credential configuration, and secure disconnect controls.
- **Integration Test Battery**: Comprehensive Vitest test suites verifying Xero OAuth/GST, PayPal orders, Zoho sync, OpenAI compatibility, and S3 connectivity (59 passing integration tests).

### Added (Module Parity Wave 3: Platform, Documents & Floor Operations)
- **Spreadsheet Data Import (`ImportBatch`, `ImportRowError`)**: Multi-entity CSV import wizard with delimiter detection, Australian auto-mapping (`Rego`, `Odometer`, `Retail AUD`), validation, dry-run mode, and safe batch undo rollback for customers, vehicles, and inventory.
- **Inspection Reminders (`InspectionReminderCampaign`, `InspectionReminderSend`)**: Periodic reminder campaign engine calculating due dates, advance reminder windows, template token rendering, and 30-day send deduplication.
- **Document Designer (`DocumentDesign`, `DocumentDesignSnapshot`)**: 12 modular layout sections with customizable visibility and ordering, plus immutable snapshotting attached to finalized invoices and quotes.
- **Realtime Activity Bus (`RealtimeActivity`)**: Multi-tier realtime transport with local in-memory emitter for connected WebSockets and PostgreSQL-persisted activity bus with client polling fallback (ADR-039).
- **Data Settings & Encrypted Remote S3 Backups (`BackupDestination`, `BackupRun`)**: Offsite automated backup destinations with AES-256-GCM client-side encryption, SHA-256 integrity checksums, and dry-run restoration rehearsal (ADR-040).
- **Public Share Link Controls**: Configurable link expiry (7 to 90 days), terms & conditions acceptance gate, and PDF download permissions.
- **Keyboard Shortcuts Engine**: Global cheat sheet (`?`), quick search (`/`), and rapid 2-key navigation and action shortcuts.
- **Mobile Camera Handoff Route (`/(public)/p/[token]`)**: Secure mobile photo capture upload for work orders and safety inspections.
- **Technician Floor PINs & Touch Signatures (`MemberSignature`, `TechnicianLoginCode`)**: 4-to-6 digit floor PIN hashing with salt, kiosk tablet pairing token, and touch signatures.
- **Background Cron Jobs**: 4 automated jobs registered and runnable via EventBridge HTTP endpoint (`appointment-notifications`, `backup-runs`, `sweep-orphan-files`, `heartbeat`).

### Added (Module Parity Waves 1 & 2)
- **Work Order Statuses & Stages (`WorkOrderStatus`)**: Custom tenant-defined workflow statuses categorized into 6 lifecycle stages (`lead`, `booked`, `in_progress`, `review`, `completed`, `cancelled`) with automated SMS/WhatsApp notifications and audit logging.
- **Workshop Calendar & Public Holidays (`WorkshopClosure`, `TechnicianAbsence`)**: Weekly operating hours with copy-Monday shortcut, Nager.Date Australian public holiday sync (national + state/territory), custom full/partial workshop closures, technician leave, and timezone-aware DST calculations (`Australia/Sydney`).
- **Warranty Tracking & ACL Statutory Compliance**: Mandatory Australian Consumer Law (ACL) statutory text non-excludability guarantee notices on quotes, service records, and tax invoices. Document snapshots preserve terms on acceptance and invoice finalization.
- **Interactive Vehicle Condition Map (`ConditionMark`, `ConditionMarkType`)**: Vector damage diagram (sedan, hatch, estate, SUV, van, pickup/ute, motorcycle), precision panel tap-to-pin, severity grading (minor/major), note/photo attachments, and carry-over from earlier visits.
- **Diagnostic Trouble Codes (SAE J2012 / ISO DTC)**: Bundled open-standard OBD-II diagnostic fault code dictionary with instant search, code definitions, and work order/finding attachment (zero proprietary vendor dependencies).
- **Meters & Monotonic Odometer Engine**: Odometer reading entry with jump warnings (>100,000 km threshold), row-level concurrency lock on `Vehicle`, and rollback to highest remaining reading on service record deletion.
- **Equipment & Machinery Register (`Equipment`)**: Workshop asset inventory tracking make, model, serial number, calibration intervals, and overdue calibration warning banners.
- **Sequential Customer Reference Numbers**: Unique consecutive customer numbering per organization (`1001`, `1002`, etc.) with zero-collision concurrent assignment.
- **Playwright Parity E2E Specs**: 8 end-to-end specifications created in `e2e/parity/` covering all Wave 1 & 2 modules.
- **Fumadocs User Documentation**: Added comprehensive documentation pages for all Wave 1 & 2 modules in `content/docs/`.

### Changed & Hardened
- **Marine Terminology Purge (Exclusion #7)**: Complete removal of all boat/marine/vessel terminology and diagrams across `src/`, `public/`, `messages/` (all 12 locales), and `content/docs/`, establishing a clean automotive workshop focus.
- **Status Lifecycle Architecture (ADR-038)**: Formalized 6-stage lifecycle preserving quote leads, QA review, and zero data destruction on cancellation.
- **Multi-Tenant RLS & Security**: Row-level security (`ENABLE` and `FORCE ROW LEVEL SECURITY`) with `withTenant` wrapper and `wrms_app` runtime grants across all additive models.
