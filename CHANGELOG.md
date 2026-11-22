# WRMS Pro — Changelog

All notable changes to the WRMS Pro repository and application are documented in this file.

## [Unreleased] - 2026-11-22 (Release Branch: `release/wrmspro-parity-audit`)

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
