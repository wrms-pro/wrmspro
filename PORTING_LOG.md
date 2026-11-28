# WRMS Pro — TorqVoice Reference & Feature Porting Log

This log records the independent architectural evaluation and functional comparison between WRMS Pro and the TorqVoice reference repository (`https://github.com/Torqvoice/torqvoice.git` at commit `a071f61b3093d0795352e9451d4ac8c6545f57a4`).

---

## 1. Legal & Licensing Determination
- **TorqVoice Licence**: Elastic License 2.0 (ELv2).
- **Core SaaS Restriction**: ELv2 explicitly forbids providing the software to third parties as a hosted or managed service.
- **WRMS Pro Licence**: Proprietary Software Licence, Copyright (c) 2026 Origo One. All rights reserved.
- **Common Ownership**: Not established.
- **Permission**: Zero source code copying authorized. All functional enhancements must be 100% original, independent implementations matching WRMS Pro’s existing architecture, Australian business context, and design tokens.
- **Accidental Rebranding Grep**: Completed case-insensitive grep across `src/`, `public/`, and `prisma/` for `torqvoice`. **Result: 0 matches found**.

---

## 2. Feature Comparison & Porting Decisions

| Feature / Capability | TorqVoice Reference Path | Licensing Decision | WRMS Pro Status & Architecture | Porting Decision | WRMS Pro Implementation Files | Test Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Subscription & Trial Enforcement** | N/A (TorqVoice is open-core self-hosted without 14-day SaaS trial limits) | Original independent design | Implemented 14-day free trial enforcement (`>= graceDeadline`) and mutation guards | Implemented independently in WRMS Pro | `src/lib/features.ts`, `src/lib/trial.ts`, `src/lib/cron/check-subscriptions.ts`, `src/lib/with-auth.ts` | `trial-enforcement-lifecycle.test.ts` (10/10 passed) |
| **End-to-End Testing (Playwright)** | `e2e/` (Playwright setup with Chromium fixtures and test runners) | Architectural pattern study only | Previously absent in WRMS Pro | Implemented independent Australian E2E suite | `playwright.config.ts`, `e2e/specs/trial-lifecycle.spec.ts`, `e2e/specs/use-cases.spec.ts`, `e2e/specs/customer-portal.spec.ts`, `e2e/specs/invoices-tax.spec.ts` | Playwright test suite configured |
| **Vehicle Condition Mapping** | `src/features/condition-map/` (SVG visual body inspection panels) | Independent design | WRMS Pro has comprehensive EU & Basic defect inspection scales with 5 condition tokens, defect catalogues, and photo capture | Preserved WRMS Pro native inspection architecture; expanded marketing use cases | `src/features/inspections/` (`conditions.ts`, `defectCatalogue.ts`, `InspectionPDF.tsx`) | 40+ inspection tests passed |
| **Fault Code Lookups (OBD2/OEM)** | `src/features/fault-codes/` | Independent design | WRMS Pro stores fault codes and diagnostic notes directly on inspection items and service records | Retain WRMS Pro service-record architecture; plan external OBD2 API integration in Phase 6 | `src/features/vehicles/`, `src/features/inspections/` | Diagnostic note coverage verified |
| **Multi-Bay Scheduling & Calendar** | `src/features/workshop-calendar/` | Independent design | WRMS Pro has full Work Board with real-time lane updates, technician drag-and-drop, and calendar | Preserved WRMS Pro native Workboard & Calendar | `src/features/workboard/`, `src/features/calendar/` | Workboard week-number & lease tests passed |
| **Timesheets & Technician Tracking** | `src/features/time-tracking/` | Independent design | WRMS Pro has a dedicated `timesheets` module with labour presets and technician efficiency calculations | Preserved WRMS Pro timesheet engine | `src/features/timesheets/`, `src/features/labor-presets/` | `technician-efficiency.test.ts` passed |
| **Use Cases Marketing Hub** | Public website documentation | Original marketing copy | Added 11 new public pages covering all workshop verticals with screenshots | Implemented independently | `src/app/(public)/use-cases/` (11 pages), `src/lib/use-cases-data.ts`, `src/components/use-case-view.tsx` | All 235 routes static-generated cleanly |

---

## 3. Brand & Context Integrity
- **Currency**: AUD strictly enforced. No non-Australian currency defaults imported.
- **Taxation**: 10% Australian GST handled per ADR-010.
- **Timezone**: `Australia/Sydney` and workshop IANA timezones respected.
- **Norwegian/Marine Terminology**: Excluded (no Vipps, boat panels, or Norwegian locale assumptions).
