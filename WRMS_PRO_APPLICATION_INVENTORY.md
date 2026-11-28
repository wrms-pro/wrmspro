# WRMS Pro — Comprehensive Application Component & Route Inventory

**Audit Date:** 22 November 2026  
**Auditor Role:** Principal Software Architect, Senior Full-Stack Engineer, Security & QA Auditor  
**Release HEAD:** `843e1b3`  
**Target Production Branch:** `origin/main`  
**Scope:** Complete inventory across all 39 feature domains, 176 routes (pages, presenter, public, API routes), 84 database models, and 61 Prisma migrations.

---

## 1. Executive Inventory Totals
- **Feature Domains:** Exactly **39 feature domains** located in `src/features/`.
- **Total Application Routes:** **176 distinct routes**
  - Authenticated Pages: **75 pages** (`src/app/(authenticated)/`)
  - Presenter View: **1 page** (`src/app/(presenter)/work-board/presenter/`)
  - Public Marketing, Portal & Booking: **47 pages** (`src/app/(public)/`)
  - API & Webhook Endpoints: **53 route handlers** (`src/app/api/`)
- **Database Catalog Totals:**
  - Public Database Tables: **84 tables** (83 application models + 1 `_prisma_migrations`)
  - Tables Protected by RLS & FORCE RLS: **71 tables**
  - Platform / Non-Tenant Tables: **13 tables** (6 Better Auth + 6 platform configs + 1 migrations)
  - Foreign Key Relationships: **141 foreign keys**
  - Applied Prisma Migrations: **61 migrations** in sequence from `0_init` through `20261120000000_two_factor`

---

## 2. Inventory of the 39 Feature Domains (`src/features/`)

| # | Feature Domain | Directory Path | Core Business Purpose | Auth & Tenancy Level | Key Actions & Models |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **admin** | `src/features/admin/` | Superadmin platform governance, organization inspection, broadcast banner settings | Superadmin (`withSuperAdmin`), Platform Scope | `getAdminStats`, `broadcast-settings` |
| **2** | **ai** | `src/features/ai/` | AI diagnostic copilot, natural language vehicle summaries, customer messaging assistant | Authenticated Member, Org Scoped | `ai_chats`, `ai_chat_messages`, `ai_generated_messages` |
| **3** | **audit** | `src/features/audit/` | Immutable compliance audit trail logging platform and workshop-level events | Member / Platform Scope | `audit_logs`, `logAudit`, `withPlatformScope` |
| **4** | **billing** | `src/features/billing/` | Subscription tier checks, feature gating, recurring invoices, trial enforcement | Authenticated Member, Org Scoped | `requireActiveSubscription`, `recurring_invoices` |
| **5** | **calendar** | `src/features/calendar/` | Workshop schedule view, external calendar synchronizer (Google, Outlook) | Authenticated Member, Org Scoped | Google/Outlook OAuth sync, technician appointments |
| **6** | **custom-fields** | `src/features/custom-fields/` | Workshop-specific schema extensions for vehicles, customers, work orders | Authenticated Member, Org Scoped | `custom_field_definitions`, `custom_field_values` |
| **7** | **customers** | `src/features/customers/` | CRM customer profiles, communication history, vehicle ownership links | Authenticated Member, Org Scoped | `customers`, `customerActions.ts` |
| **8** | **dashboard** | `src/features/dashboard/` | Realtime workshop operational KPI metrics, financial summary widgets | Authenticated Member, Org Scoped | `dashboard_widgets`, revenue metrics |
| **9** | **docs** | `src/features/docs/` | Fumadocs documentation engine for user-facing and API guidance | Public / Unauthenticated | `docs-search`, documentation Markdown |
| **10** | **email** | `src/features/email/` | Transactional email dispatching via AWS SES SMTP, templated PDF attachments | System / Worker Scoped | SES nodemailer transporter, `email-templates` |
| **11** | **inspections** | `src/features/inspections/` | Digital vehicle health inspections, custom templates, defect grading, photo uploads | Authenticated Member, Org Scoped | `inspection_templates`, `inspections`, `inspection_items` |
| **12** | **integrations** | `src/features/integrations/` | 9 vehicle registries, calendar sync, video meetings, and QuickBooks accounting | Authenticated Member, Org Scoped | OAuth PKCE adapters, `IntegrationsSupportMatrix` |
| **13** | **inventory** | `src/features/inventory/` | Spare parts catalogue, stock tracking, purchase orders, low stock alerts | Authenticated Member, Org Scoped | `inventory_parts`, `purchase_orders`, `stock_movements` |
| **14** | **invoices** | `src/features/invoices/` | Financial invoice generation, PDF exports, payments, 10% AUD GST calculation | Authenticated Member, Org Scoped | `invoices`, `payments`, ADR-010 integer cents |
| **15** | **labor-presets** | `src/features/labor-presets/` | Standard job rate cards, flat-rate labor times, package operations | Authenticated Member, Org Scoped | `labor_presets`, `labor_preset_items` |
| **16** | **messaging** | `src/features/messaging/` | Omnichannel communication hub (SMS, WhatsApp, Telegram, Email) | Authenticated Member, Org Scoped | Message threads, delivery status tracking |
| **17** | **notifications** | `src/features/notifications/` | In-app user notifications, job assignment alerts, customer approvals | Authenticated User, Org Scoped | `notifications`, notification bell |
| **18** | **onboarding** | `src/features/onboarding/` | New workshop setup wizard, initial workshop profile, team invitations | Authenticated User | Initial setup, portal slug selection |
| **19** | **payments** | `src/features/payments/` | Customer portal checkout, Stripe Elements, surcharge calculations | Customer Token / Member | Stripe PaymentIntent, `payments` table |
| **20** | **portal** | `src/features/portal/` | Customer portal dashboard, quote approvals, invoice review, service request | Customer Session Token | `customer_sessions`, `customer_magic_links` |
| **21** | **quotes** | `src/features/quotes/` | Estimate preparation, parts/labor line items, customer approval lifecycle | Authenticated Member, Org Scoped | `quotes`, `quote_parts`, `quote_labor` |
| **22** | **report-schedule** | `src/features/report-schedule/` | Automated periodic PDF/CSV report generation and email dispatch | System / Org Scoped | `report_schedules`, cron generator |
| **23** | **reports** | `src/features/reports/` | Financial analytics, technician efficiency, parts profit, gross margin | Authenticated Member, Org Scoped | SQL aggregations, date-window calculations |
| **24** | **scheduled-messages** | `src/features/scheduled-messages/` | Future appointment reminders, service recall alerts, MOT/rego alerts | System / Org Scoped | `scheduled_messages`, background cron |
| **25** | **search** | `src/features/search/` | Global fuzzy search across vehicles, customers, work orders, invoices | Authenticated Member, Org Scoped | Debounced multi-entity search |
| **26** | **settings** | `src/features/settings/` | Workshop preferences, operating hours, tax rates, logos, portal styling | Authenticated Admin, Org Scoped | `app_settings`, workshop metadata |
| **27** | **sms** | `src/features/sms/` | Twilio, Telnyx, and Vonage SMS gateway integration with inbound webhooks | Authenticated Member, Org Scoped | `sms_messages`, inbound webhook parser |
| **28** | **status-reports** | `src/features/status-reports/` | Shareable customer vehicle repair progress tracking link | Public Token / Org Scoped | `status_reports`, customer progress view |
| **29** | **subscription** | `src/features/subscription/` | Stripe SaaS billing, plan tier limits, trial expiration cron checks | Authenticated Owner, Org Scoped | `subscriptions`, Stripe Billing Portal |
| **30** | **support** | `src/features/support/` | In-app support ticketing, diagnostic telemetry submission to Origo One | Authenticated Member | `api/protected/support`, SES email dispatch |
| **31** | **team** | `src/features/team/` | Staff member management, role assignments, cryptographic invitations | Authenticated Admin, Org Scoped | `organization_members`, `team_invitations` |
| **32** | **telegram** | `src/features/telegram/` | Telegram Bot API integration for customer chats and technician alerts | Authenticated Member, Org Scoped | `telegram_messages`, Telegram webhook |
| **33** | **timesheets** | `src/features/timesheets/` | Clock-in/clock-out, technician worked hours, billable labor efficiency | Authenticated Member, Org Scoped | `time_entries`, timesheet actions |
| **34** | **tire-hotel** | `src/features/tire-hotel/` | Seasonal wheel & tire storage management, tread depth wear grading | Authenticated Member, Org Scoped | `tire_sets`, `tire_locations`, `tire_measurements` |
| **35** | **users** | `src/features/users/` | User account profiles, avatars, password changes, passkeys, 2FA | Authenticated User | Better Auth user profile management |
| **36** | **vehicles** | `src/features/vehicles/` | Fleet vehicle profiles, VIN decoder, registration lookup, service history | Authenticated Member, Org Scoped | `vehicles`, `vehicle_findings`, NHTSA decoder |
| **37** | **webhooks** | `src/features/webhooks/` | Outbound event webhooks, SSRF-safe URL validation, HMAC-SHA256 signing | Authenticated Admin, Org Scoped | `webhooks`, `webhook_deliveries` |
| **38** | **whatsapp** | `src/features/whatsapp/` | WhatsApp Business API integration for interactive customer approvals | Authenticated Member, Org Scoped | `whatsapp_messages`, WhatsApp webhook |
| **39** | **workboard** | `src/features/workboard/` | Live drag-and-drop repair board, bay assignments, realtime status updates | Authenticated Member, Org Scoped | `service_records`, `next-ws` realtime sync |

---

## 3. Database Catalog & Model Inventory (84 Tables)

### A. RLS & FORCE RLS Protected Tables (71 Tables)
- **41 Standard Organization Tables:** `app_settings`, `vehicles`, `service_records`, `reminders`, `customers`, `labor_presets`, `inventory_parts`, `stock_movements`, `quotes`, `custom_field_definitions`, `dashboard_widgets`, `roles`, `subscriptions`, `inspection_templates`, `inspections`, `inspection_quote_requests`, `notifications`, `sms_messages`, `telegram_messages`, `whatsapp_messages`, `technicians`, `work_bays`, `customer_magic_links`, `customer_sms_codes`, `service_requests`, `ai_chats`, `status_reports`, `report_schedules`, `scheduled_messages`, `webhooks`, `tire_warehouses`, `tire_locations`, `tire_sets`, `tire_set_attachments`, `tire_movements`, `tire_treatments`, `time_entries`, `invoices`, `suppliers`, `purchase_orders`, `price_lists`.
- **1 Dual-Arm Platform / Tenant Table:** `audit_logs` (enforcing organization ID or platform scope NULL).
- **3 Credential-Scoped Dual-Arm Tables:** `organization_members` (admitting user ID or org ID), `team_invitations` (admitting token or org ID), `customer_sessions` (admitting session token or org ID).
- **26 Cascade Dependent Child Tables:** `service_parts`, `service_labor`, `service_attachments`, `quote_parts`, `quote_labor`, `quote_attachments`, `vehicle_findings`, `inspection_template_sections`, `inspection_template_items`, `inspection_items`, `recurring_invoices`, `recurring_parts`, `recurring_labor`, `custom_field_values`, `stored_images`, `notes`, `fuel_logs`, `payments`, `tire_measurements`, `purchase_order_lines`, `price_list_items`, `ai_generated_messages`, `ai_chat_messages`, `webhook_deliveries`, `labor_preset_items`, `labor_preset_parts`.

### B. Platform & System Tables (13 Tables)
- **6 Better Auth Core Tables:** `users`, `sessions`, `accounts`, `verifications`, `two_factor`, `passkeys`.
- **6 Platform Governance Tables:** `organizations`, `permissions`, `system_settings`, `subscription_plans`, `job_leases`, `rate_limit_counters`.
- **1 Prisma Migration Tracker:** `_prisma_migrations`.
