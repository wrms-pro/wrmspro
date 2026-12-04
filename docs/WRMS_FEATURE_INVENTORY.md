# WRMS Pro — Feature Inventory

## Update — 27 September 2026 (documentation v1.1)

Re-audited against `wrms-pro/wrmspro` `main` @ `8d319c7` and the running application (local build with Australian demo data). The application **was** run for this update, and screenshots were taken from it. The v1.0 inventory below is kept as the baseline; this section records what changed since commit `764fae6`.

### New since the baseline

| Feature | Status | Route / UI | Permission | Docs page | Screenshot |
|---|---|---|---|---|---|
| Customer portal (sign-in by email link or SMS code; dashboard, vehicles, invoices, quotes, inspections, service requests) | VERIFIED (run end to end) | `/portal/<slug>`; **Settings → Customer Portal** | Settings → Edit to configure; every paid plan | customer-experience/customer-portal | 7 |
| Public online booking | VERIFIED (page run; submission not submitted) | `/book/<slug or id>`; link now in **Settings → Customer Portal** | Portal must be on | customer-experience/online-booking | 1 |
| Booking links in reminder emails ("Inspection reminders") | PARTIALLY VERIFIED (settings run; email not sent) | **Settings → Inspection reminders**, `/book/reminder/…` | Settings → Edit | customer-experience/online-booking | 1 |
| Technician time clock and Timesheets (overview, entries, corrections, CSV export) | VERIFIED | work order clock panel; **Business → Timesheets** | Timesheets → View / Edit | workshop/timesheets, workshop/technicians | 2 |
| Job activity alerts (technician changed, completed, parked, resumed) | VERIFIED (settings) | **Settings → Alerts** | Settings → Edit | administration/notifications | 1 |
| Editable email templates (6 templates, placeholders, restore built-in) | VERIFIED | **Settings → Email templates** | Settings → Edit | administration/email-templates | 1 |
| Apps & API catalogue (connected / available / built-in / coming soon; search, categories) | VERIFIED | **Settings → Apps & API** | Settings → Edit | administration/integrations | 1 |
| Tax breakdown (named tax components with registration number, up to 5) | VERIFIED | **Settings → Tax** | Settings → Edit | billing/gst-tax | 1 |
| Technician efficiency and utilisation in Reports; CSV export | PARTIALLY VERIFIED (page run) | **Reports** | Reports → View | workshop/reports | 1 |
| Annual billing, trial carry-over, plan buttons (Subscribe / Upgrade / Downgrade) | VERIFIED | **Settings → Subscription** | Owner/Admin or Settings → Edit | administration/subscription | 1 |
| Australian defaults (AUD, km, Sydney time) | VERIFIED | all documents | — | administration/organisation-settings | 1 |
| Explicit member roles (role-less members have no access) | VERIFIED (code) | **Settings → Team / Roles** | — | administration/roles-and-permissions | 2 |
| Documentation inside the app (`/docs`, search, Settings → About) | VERIFIED | `/docs`, **Settings → About** | Public | resources/support | 1 |

### Changed or corrected in the documentation

- *Customer portal* was documented as "not available" (SOT-001). It is available; the page was rewritten.
- *Automated reminders* (SOT-005): customers can now be emailed automatically, with a booking link, when a reminder comes due.
- *Members without a role* (SOT-010): now no access, not full access.
- *Regional defaults* (SOT-017): now AUD, kilometres, Australia/Sydney.
- *Support contact details*: support@wrmspro.com.au, phone 0434 930 437 (`tel:+61434930437`), contact form, 100 George Street, Sydney NSW 2000, Australia (AEST/AEDT).
- *AI settings*: reached through **Settings → Apps & API** (the separate AI menu item was removed). Providers: OpenAI, Anthropic.
- *Google sign-in*: available on the sign-in and sign-up pages.

### Still open (see WRMS_DOCUMENTATION_AUDIT.md §5)

SOT-003 (no public REST API vs "API access" on the pricing page), SOT-004 (SMS "10¢ per message" vs the workshop's own provider), SOT-007 (plan feature tiers on the pricing page vs identical features in the app).

---

# v1.0 baseline (25 September 2026)

| | |
|---|---|
| Documentation version | WRMS Documentation v1.0 (client review) |
| Audit date | 25 September 2026 |
| Repository audited | `github.com/wrms-pro/wrmspro`, branch `main`, commit `764fae6` (25 Sep 2026, "Merge pull request #4 from wrms-pro/fix/build-size") |
| Website audited | `https://www.wrmspro.com.au/` (home page and `/pricing` source in the repository) |
| Method | Read-only source review: routes (`src/app`), feature modules (`src/features`), shared logic (`src/lib`), Prisma schema (83 models), English UI strings (`messages/en`, 6,241 strings), repository docs (`README.md`, `DESIGN.md`, `docs/`) |
| Not done | The application was **not** run. No production data, credentials or environments were accessed. No screenshots were taken. |

The WRMS Pro repository was treated as read-only reference material. Nothing in it was changed.

## Classification

| Status | Meaning in this inventory |
|---|---|
| **VERIFIED** | A reachable route/UI, server logic and data model exist in the current `main` branch, and the documented behaviour was read in the code. |
| **PARTIALLY VERIFIED** | The feature exists, but part of its behaviour (or part of what is advertised) could not be confirmed, or depends on configuration outside the code. |
| **UNVERIFIED** | Referenced (marketing, strings, settings keys) but the implementation could not be confirmed. Not documented as working. |
| **NOT IMPLEMENTED** | Advertised or planned, but absent from the current code. |
| **INTERNAL ONLY** | Exists, but is for WRMS Pro operators or engineering, not customers. Not documented publicly. |

"User-facing status" says whether a workshop user can reach it today. "Documentation status" says what the review site does with it.

Permissions use the application's own vocabulary: built-in membership tiers **Owner**, **Admin**, **Member**, plus **custom roles** that grant `action` on `subject` (for example *Invoices → Void*). Owners, Admins and custom roles marked *Full admin access* can do everything. **Changed since this baseline:** members with **no** custom role now have **no** access (`src/lib/permissions.ts`, `UNASSIGNED_MEMBER_ACCESS = 'none'`); existing role-less members were given a *Full access (migrated)* role.

---

## 1. Account, onboarding and organisation

| Feature | Description | Status | User-facing | Route / UI | API / server | Model | Permissions | Dependencies & related | Known limitations | Docs |
|---|---|---|---|---|---|---|---|---|---|---|
| Sign up & email verification | Email + password account; email must be verified; verification link signs the user in and continues to onboarding | VERIFIED | Yes | `/auth/sign-up`, `/auth/verify-email` | `api/public/auth/[...all]` (better-auth) | `User`, `Verification` | Public | Email delivery; Cloudflare Turnstile on sign-in/up | Password rule: 8–128 chars with upper, lower, number, symbol (`lib/password-policy.ts`). One Account-page string still says "at least 8 characters" only | `getting-started/account-setup` |
| Sign in with Google | OAuth sign-in | PARTIALLY VERIFIED | Depends on deployment config | `/auth/sign-in` | better-auth social provider | `Account` | Public | Google OAuth client configured by WRMS Pro | Could not confirm it is enabled in production | Mentioned with caveat |
| Two-factor authentication | Authenticator-app TOTP with backup codes | VERIFIED | Yes | Settings → Account; `/auth/verify-2fa` | better-auth two-factor plugin | `TwoFactor` | Own account | — | Fixed 24 Sep 2026 (migration `20260924000000`); needs that migration in production | `administration/security` |
| Passkeys | Passkey model exists | UNVERIFIED | Not found in UI strings | — | — | `Passkey` | — | — | No UI found | Not documented |
| Password reset | Forgot/reset password by email; all sessions revoked on reset | VERIFIED | Yes | `/auth/forgot-password`, `/auth/reset-password` | better-auth | `Verification` | Public | Email | — | `troubleshooting/login-problems` |
| Email change | Requires current password; confirmation link to new address; old address notified; sessions revoked | VERIFIED | Yes | Settings → Account | `api/public/confirm-email-change` | `User` | Own account | Email | — | `administration/security` |
| Onboarding wizard | Name the workshop, choose **Explore Demo** (sample data) or **Clean Slate** | VERIFIED | Yes | `/onboarding`, `/onboarding/finalize` | `features/onboarding` | `Organization`, `Subscription` | New user | Trial | Sample data can be removed later in one action | `getting-started/workshop-setup` |
| Getting-started checklist | Dashboard card: add customer, add vehicle, create work order, send/download invoice | VERIFIED | Yes | Dashboard | `features/onboarding` | settings | Any member | — | Dismissible | `getting-started/first-steps-checklist` |
| Free trial | 14-day trial for a new organisation | VERIFIED | Yes | — | `lib/features.ts` `TRIAL_DAYS = 14` | `Subscription` | — | Stripe for paid plans | After trial lapses the org drops to a locked "free" state until subscribed | `administration/subscription` |
| Multiple workshops (organisations) | A user can belong to / create several organisations and switch between them | VERIFIED | Yes | Sidebar organisation switcher, **Add New Company** | `features/team`, `lib/active-organization.ts` | `Organization`, `OrganizationMember` | Owner of each | Plan limit `maxOrganizations` | Limits in code: Starter 1, Small 3, Team 5, Large 10. Website says multi-org is for Team and Large — see SOT-006 | `administration/organisation-settings` |
| Service type (Automotive / Marine) | Changes labels (Vehicles ↔ Vessels, mileage ↔ engine hours) | VERIFIED | Yes | Settings → Company | settings | `AppSetting` | Settings → Edit | — | Marine is not marketed on the AU website | Mentioned briefly |
| Localisation | 12 UI languages; option to force workshop language on customer pages; default phone country code | VERIFIED | Yes | Settings → Localization | `next-intl` | `AppSetting` | Settings → Edit | — | Default English UI strings use US spelling ("Labor", "Tire", "Organization") | `administration/organisation-settings` |
| Appearance | Light/dark theme | VERIFIED | Yes | Settings → Appearance | — | — | Any | — | — | `administration/organisation-settings` |
| Install as app (PWA) | Installable web app; offline page when the network drops | VERIFIED | Yes | Settings → Install; install prompt | `public/sw.js` | — | Any | Browser support | Offline = an offline notice page only; data is **not** available offline | `administration/install-app` |

## 2. Team, roles and permissions

| Feature | Description | Status | User-facing | Route / UI | API / server | Model | Permissions | Related | Known limitations | Docs |
|---|---|---|---|---|---|---|---|---|---|---|
| Team members & invitations | Invite by email; invitation link valid 7 days; pending invitations can be copied or cancelled | VERIFIED | Yes | Settings → Team | `features/team` | `TeamInvitation`, `OrganizationMember` | Owner/Admin (Settings → Edit) | Plan user limit + paid extra users | — | `administration/users` |
| Built-in tiers | Owner, Admin, Member | VERIFIED | Yes | Settings → Team | `lib/permissions.ts` | `OrganizationMember.role` | — | — | A Member with no custom role currently has full access (SOT-010) | `administration/roles-and-permissions` |
| Custom roles | Named roles with per-area permissions or *Full admin access* | VERIFIED | Yes | Settings → Roles | `features/settings` | `Role`, `Permission` | Settings → Edit | Sidebar visibility follows View permission | A role cannot be deleted while members hold it | `administration/roles-and-permissions` |
| Permission areas | Dashboard, Vehicles, Customers, Work Orders, Quotes, Services, Billing, Invoices (incl. Approve/finalise, Void), Inventory (incl. Adjust stock), Labor Presets, Inspections, Tire Hotel (incl. Manage storage layout), Reports (incl. schedules), Work Board, AI Assistant, Settings, Suppliers, Purchasing (incl. Send/approve, Receive goods) | VERIFIED | Yes | Settings → Roles | `permissionGroups` | `Permission` | — | — | — | `administration/roles-and-permissions` |
| Super admin / platform admin | Platform-wide admin panel (organisations, users, system settings) | INTERNAL ONLY | WRMS Pro staff | `/admin/*` | `features/admin` | — | Super admin | — | — | Not documented |

## 3. Workshop operations

| Feature | Description | Status | User-facing | Route / UI | API / server | Model | Permissions | Related | Known limitations | Docs |
|---|---|---|---|---|---|---|---|---|---|---|
| Dashboard | Customisable card layout: stats, my jobs, active jobs, reminders, messages, notifications, inspections, service requests, quote requests/responses, recent activity, observations, maintenance; custom table cards | VERIFIED | Yes | `/dashboard` | `features/dashboard` | `DashboardWidget` | Dashboard → View | — | Some cards (service requests) are fed by the portal, which has no UI (SOT-001) | `workshop/dashboard` |
| Global search | Ctrl+K palette across records the user may read | VERIFIED | Yes | Header | `features/search` | — | Filtered by readable subjects | — | — | `workshop/dashboard` |
| Quick Add | Create work order, customer, vehicle, quote, part, inspection from the header | VERIFIED | Yes | Header | — | — | Per area | — | — | `workshop/dashboard` |
| Customers | Customer records with auto-numbering, company, tax ID, tax-exempt flag, notes, price list; tabs for vehicles, messages, requests, SMS/Telegram/WhatsApp | VERIFIED | Yes | `/customers`, `/customers/[id]` | `features/customers` | `Customer` | Customers → CRUD | Vehicles, price lists, messaging | Deleting a customer unlinks (does not delete) vehicles | `workshop/customers` |
| Customer import | CSV, TSV, TXT or vCard; duplicate detection with Skip/Merge/New | VERIFIED | Yes | Customers → **Import** | `ImportCustomersDialog` | `Customer` | Customers → Create | — | Customers only (no vehicle CSV import) | `getting-started/data-import` |
| Vehicles | Make, model, year, VIN, plate, colour, mileage, fuel, transmission, engine; photo; archive; notes; fuel log; reminders; service history | VERIFIED | Yes | `/vehicles`, `/vehicles/[id]` | `features/vehicles` | `Vehicle`, `Note`, `FuelLog` | Vehicles → CRUD | Customers, work orders | — | `workshop/vehicles` |
| Work orders | Job record ("service record" in code): title, type, status, technician, bay, schedule, parts, labour, discount, tax, notes, warranty, attachments (images/video/documents), status reports, time clock | VERIFIED | Yes | `/work-orders`, `/vehicles/[id]/service/new`, `/vehicles/[id]/service/[id]` | `features/vehicles/Actions/serviceActions.ts` | `ServiceRecord`, `ServicePart`, `ServiceLabor`, `ServiceAttachment` | Work Orders / Services → CRUD | Invoices, inventory, work board | Two list/detail vocabularies: statuses stored with hyphens; UI detail picker offers 4 of 7 statuses | `workshop/work-orders` |
| Work order statuses | Pending, In Progress, Paused, Waiting for Parts, Waiting for Approval, Completed, Cancelled; enforced transitions | VERIFIED | Yes | Work Orders list/detail | `lib/work-order-status.ts` | `ServiceRecord.status` | Work Orders → Edit | Time clock | Pending cannot jump to Completed | `workshop/work-orders` |
| Parts-only (counter) sale | Invoice with no vehicle | VERIFIED | Yes | New Work Order → **Parts-Only Sale**; `/sales/[serviceId]` | serviceActions | `ServiceRecord` (vehicleId null) | Work Orders → Create | Inventory | — | `billing/invoices` |
| Warranty on a job | Months, mileage limit, terms; Active/Expiring/Expired | VERIFIED | Yes | Work order → Warranty | `lib/warranty.ts` | `ServiceRecord.warranty*` | Work Orders → Edit | Invoice | — | `workshop/work-orders` |
| Technicians | Board technicians with colour, active flag, daily capacity; may link to a user | VERIFIED | Yes | Work Board → **Add Technician**; Settings → Workshop | `features/workboard` | `Technician` | Work Board → CRUD | Work orders, inspections | — | `workshop/technicians` |
| Work bays | Lifts/ramps/bays with colour and daily capacity | VERIFIED | Yes | Work Board → **Add work bay** | `features/workboard` | `WorkBay` | Work Board → CRUD | — | — | `workshop/technicians` |
| Work Board | Day/Week board, lanes per technician or bay, Timeline or Overview layout, drag to schedule, job popover (**Edit job**, **Remove from board**), Presenter (TV) mode | VERIFIED | Yes | `/work-board`, `/work-board/presenter` | `features/workboard` | `ServiceRecord`, `Inspection` | Work Board → CRUD | Technicians, bays | Real-time updates run per server process (README) | `workshop/work-board` |
| Calendar | Month calendar of work orders, reminders, quotes, scheduled messages; right-click day actions | VERIFIED | Yes | `/calendar` | `features/calendar` | — | Work Orders → View | — | There is no separate "booking" record: a booking is a work order with a date/time | `workshop/scheduling` |
| Time clock | Start/stop technician time on a job; one running clock per technician; billable minutes | VERIFIED | Yes | Work order → time clock panel; header running-clock indicator | `timeEntryActions.ts` | `TimeEntry` | Work Orders → Edit | Reports (technicians) | Hours on the invoice are still entered as labour lines | `workshop/technicians` |
| Inspections | Template-based digital inspections; EU defect scale or Pass/Attention/Fail; measurements, photos, notes; complete/reopen; certificate details; PDF; share link | VERIFIED | Yes | `/inspections`, `/inspections/[id]` | `features/inspections`, `api/protected/inspections/[id]/pdf` | `Inspection*` | Inspections → CRUD | Quotes, work orders, share links | Built-in regulatory presets are EU (Directive 2014/45/EU); no Australian standard presets (SOT-012) | `workshop/inspections` |
| Inspection templates | Builder, presets library, import/export, default template | VERIFIED | Yes | Inspections → Manage templates | `features/inspections` | `InspectionTemplate*` | Inspections → CRUD | — | — | `workshop/inspections` |
| Inspection → quote / work order | Create a quote or a work order from a completed inspection with a defect | VERIFIED | Yes | Inspection page actions | `features/inspections` | `Quote.inspectionId`, `ServiceRecord.inspectionId` | Quotes/Work Orders → Create | — | Available once a defect is recorded | `tutorials/inspection-to-quote` |
| Observations (findings) | Vehicle findings with severity (High/Medium/Low) and status; shown on invoices | VERIFIED | Yes | `/observations`; vehicle page | `features/vehicles` | `VehicleFinding` | Vehicles | Invoice, dashboard | — | `workshop/service-history` |
| Service history & PDF | Per-vehicle job history; downloadable service history PDF; AI summary (if AI enabled) | VERIFIED | Yes | Vehicle page | `api/protected/vehicles/[id]/service-history-pdf` | `ServiceRecord` | Vehicles → View | AI | Large PDFs can be slow (known limit §7) | `workshop/service-history` |
| Predicted maintenance | Predicts mileage from history and flags vehicles approaching a service interval | VERIFIED | Opt-in | Settings → Maintenance; vehicle/dashboard | `features/settings` | `Vehicle.maintenance*` | Settings → Edit | — | Prediction only as good as recorded mileage | `workshop/service-history` |
| Labor presets | Saved bundles of labour lines + parts, added to jobs/quotes | VERIFIED | Yes | `/labor-presets` | `features/labor-presets` | `LaborPreset*` | Labor Presets → CRUD | Work orders, quotes | Onboarding seeds six presets | `workshop/labor-presets` |
| Reports | Financial, Revenue, Past Due Invoices, Tax, Services, Customers, Inventory, Technicians, Parts, Job Analytics, Retention, Vehicles; CSV/PDF export | VERIFIED | Plan: reports | `/reports` | `features/reports` | — | Reports → View | — | Days are grouped in UTC, not workshop time (known limit §3). Monthly "Collected" grouping rule undecided (SOT-015) | `workshop/reports` |
| Scheduled reports | Email reports on a schedule to recipients | VERIFIED | Plan: reports | Settings → Report schedule | `features/report-schedule`, cron | `ReportSchedule` | Reports → Create/Edit/Delete | Email | Depends on scheduled jobs running in production | `workshop/reports` |
| Tire Hotel (tyre storage) | Seasonal tyre sets: warehouses, locations, check-in/out, measurements, treatments, labels, next-season forecast, billing onto jobs | VERIFIED | Opt-in per workshop + plan | `/tire-hotel/*`, Settings → Tire hotel | `features/tire-hotel` | `Tire*` | Tire Hotel → CRUD/Manage | Work orders, quotes | Menu item hidden until switched on | `workshop/tyre-hotel` |
| AI Assistant | Chat about workshop data; AI service descriptions; vehicle history summary; AI part auto-fill from photo | PARTIALLY VERIFIED | Opt-in; workshop supplies its own AI provider API key | `/ai`, Settings → AI | `features/ai`, `lib/ai.ts` | `AiChat*` | AI Assistant → View | Third-party AI provider | Output quality and data handling depend on the chosen provider; provider list not fully confirmed | `administration/ai-assistant` |
| Custom fields | Extra fields on records; shown on invoice layout | VERIFIED | Plan: customFields | Settings → Custom fields; Invoice → Custom Fields tab | `features/custom-fields` | `CustomField*` | Settings → Edit | Invoice layout | Entity types not fully enumerated here | `administration/custom-fields` |

## 4. Inventory and purchasing

| Feature | Description | Status | User-facing | Route / UI | API / server | Model | Permissions | Related | Known limitations | Docs |
|---|---|---|---|---|---|---|---|---|---|---|
| Parts | Part number, barcode, name, category, location, quantity, Min Qty, unit, unit cost, sell price, supplier, images | VERIFIED | Yes | `/inventory`, `/inventory/[id]` | `features/inventory` | `InventoryPart` | Inventory → CRUD | Suppliers, work orders | — | `inventory/parts` |
| Barcode scanning | Scan a barcode with the device camera to find a part, add stock or create a part | VERIFIED | Yes | Inventory → **Scan Parts** | `html5-qrcode` | `InventoryPart.barcode` | Inventory | — | Camera permission required | `inventory/stock-management` |
| Bulk markup | Set sell price = cost × multiplier across parts | VERIFIED | Yes | Inventory → Apply markup | inventoryActions | — | Inventory → Edit | Invoice settings markup | Recorded as *Bulk markup* | `inventory/stock-management` |
| Stock movements | Append-only history per part: work order, work order deleted, quote converted, manual adjustment, purchase order receipt | VERIFIED | Yes | Part → **Details & history** | `getStockMovements` | `StockMovement` | Inventory → View | Work orders, POs | — | `inventory/stock-movements` |
| Automatic stock deduction | Linked inventory parts are deducted when added to a work order and reconciled when edited, removed or the job is deleted | VERIFIED | Yes | Work order parts | `reconcileInventoryForParts` | `StockMovement` | — | — | Free-text part lines do not touch stock | `inventory/parts-on-work-orders` |
| Stock adjustment | Manual correction | VERIFIED | Yes | Part edit | inventoryActions | `StockMovement` (`manual_adjustment`) | Inventory → Adjust stock | — | — | `inventory/stock-management` |
| Low stock alerts | Opt-in; in-app grouped notification and/or email digest; default reorder point; **Check now** | VERIFIED | Opt-in | Settings → Alerts | cron `low-stock-alerts` | `InventoryPart.lowStockAlertedAt` | Settings → Edit | Email | One alert per dip below the reorder point | `inventory/low-stock` |
| Suppliers | Name, contact, phone, email, website, address, notes; archive; add part from supplier | VERIFIED | Yes | `/inventory/suppliers` | supplier actions | `Supplier` | Suppliers → CRUD | Parts, POs | Cannot delete while linked | `inventory/suppliers` |
| Purchase orders | Draft → Sent → Partial → Received, or Cancelled; lines at cost; receive goods increments stock for linked parts | VERIFIED | Yes | `/inventory/purchase-orders` | `purchaseOrderActions.ts` | `PurchaseOrder*` | Purchasing → CRUD/Approve/Manage | Suppliers, stock | **Mark as sent** records status only; no evidence WRMS emails the PO to the supplier (SOT-013) | `inventory/purchase-orders` |
| Price lists | Per-customer terms: parts discount %, labour rate override, fixed part prices | VERIFIED | Yes | Settings → Price lists; customer record | `features/settings` | `PriceList*` | Settings → Edit | Customers | — | `billing/price-lists` |
| Parts ordering from suppliers (Trade Parts Catalogues) | Online parts catalogue/ordering | NOT IMPLEMENTED | No | — | `lib/integrations/parts.ts` throws `IntegrationBlockedError` | — | — | — | Blocked on supplier API access | `administration/integrations` (listed as not available) |

## 5. Quotes, invoices and payments

| Feature | Description | Status | User-facing | Route / UI | API / server | Model | Permissions | Related | Known limitations | Docs |
|---|---|---|---|---|---|---|---|---|---|---|
| Quotes | Parts, labour, discount, tax, validity date, notes, images, documents; PDF; email; share link | VERIFIED | Yes | `/quotes`, `/quotes/[id]` | `features/quotes` | `Quote*` | Quotes → CRUD | Inspections, customers | Line items can be marked excluded | `billing/quotes` |
| Quote statuses | Draft, Sent, Accepted, Rejected, Converted, Changes Requested; Expired shown when past validity | VERIFIED | Yes | Quote page | `quoteExpiry.ts` | `Quote.status` | Quotes → Edit | — | — | `billing/quote-approval` |
| Customer quote response | On the share link: **Accept Quote** or **Request Changes** with a message; workshop notified | VERIFIED | Customer | `/share/quote/...` | `respondToQuote` | `Quote` | Public link | Notifications | There is no customer "Decline" button (SOT-009) | `billing/quote-approval` |
| Convert quote to work order | Creates a Pending work order on a vehicle; carries lines; deducts linked stock | VERIFIED | Yes | Quote page | `convertQuoteToServiceRecord` | `Quote.convertedToId` | Quotes/Work Orders | Inventory | Needs a vehicle | `tutorials/quote-to-work-order` |
| Invoices | Every work order has an invoice row kept in step with it; number format with `{year}`; next number; due days; PDF; email; share link | VERIFIED | Yes | Work order → Invoice; `/billing` | `retotalServiceRecord.ts`, `features/invoices` | `Invoice` | Invoices / Billing | Work orders | See next row | `billing/invoices` |
| Invoice status lifecycle | Draft, Issued, Paid, Void with enforced moves | PARTIALLY VERIFIED | Void: Yes. Issued/Paid: not written by any UI found | `/billing` → **Void invoice** | `invoiceStatus.ts`, `invoiceVoidActions.ts` | `Invoice.status` | Invoices → Void | — | Billing shows Paid/Partial/Unpaid from payments, not from `status` (SOT-014) | `billing/invoices` |
| Void invoice | Keeps number, records reason, stops counting as owed; does not refund | VERIFIED | Yes | `/billing` row action | `invoiceVoidActions.ts` | `Invoice.voided*` | Invoices → Void | Payments | Voided invoice cannot be paid online | `billing/invoices` |
| Payments | Record amount, date, method (Cash, Card, Transfer, Other), note; delete; Mark as Paid/Unpaid | VERIFIED | Yes | Work order → Payments | `paymentActions.ts` | `Payment` | Billing | Reports | — | `billing/payments` |
| Online invoice payment | Customer pays from the invoice link by card (Stripe), PayPal or Vipps; partial payment allowed | PARTIALLY VERIFIED | When the workshop connects a provider | `/share/invoice/...`, Settings → Payment | `lib/payment-providers`, `api/webhooks/{stripe,paypal,vipps}` | `Payment.provider` | Settings → Edit | Plan: payments | Vipps is Norway-only; provider account set-up happens outside WRMS | `billing/payments` |
| Tax (GST) | Exclusive or inclusive mode, default rate, custom label (e.g. GST), convert existing records, customer tax-exempt | VERIFIED | Yes | Settings → Tax; Settings → Currency & Tax | `lib/tax.ts` | `*.taxRate`, `taxInclusive` | Settings → Edit | — | Not AU-specific: no ABN field by name, no BAS reporting; tax label must be set to "GST" by the workshop (SOT-011) | `billing/gst-tax` |
| Discounts | None, percentage or fixed, per quote/job | VERIFIED | Yes | Quote / work order totals | `quoteSchema.ts` | `discount*` | — | — | — | `billing/invoices` |
| Parts markup | Default markup %, optional for inventory parts; cost never shown to customer | VERIFIED | Yes | Settings → Invoice | invoice settings | `markupPercent` | Settings → Edit | — | — | `billing/invoice-settings` |
| Invoice layout & templates | Visibility (logo, name, bank account, organisation number), footer, section layout, custom templates | VERIFIED | Yes (templates plan-gated) | Settings → Invoice, Settings → Templates | `features/settings` | `AppSetting` | Settings → Edit | — | — | `billing/invoice-settings` |
| Recurring invoices | Weekly…yearly template per vehicle; pause/resume; **Process Now** | VERIFIED | Yes | `/billing/recurring` | cron `recurring-invoices` | `RecurringInvoice*` | Billing | Scheduled jobs | — | `billing/recurring-invoices` |
| Billing history | Totals (revenue, collected, outstanding), filters Paid/Partial/Unpaid | VERIFIED | Yes | `/billing` | `billingActions.ts` | — | Billing → View | — | — | `billing/billing-workflow` |
| Accounting sync (Xero, MYOB) | Push invoices/payments to accounting | NOT IMPLEMENTED | No | — | `lib/integrations/accounting.ts` throws `IntegrationBlockedError` | — | — | — | Blocked on developer accounts and decisions | `administration/integrations` (not available) |

## 6. Customer experience and messaging

| Feature | Description | Status | User-facing | Route / UI | API / server | Model | Permissions | Related | Known limitations | Docs |
|---|---|---|---|---|---|---|---|---|---|---|
| Share links (quote, invoice, inspection, status report) | Public no-login pages; PDF download; view tracking; revoke link | VERIFIED | Customer | `/share/{quote,invoice,inspection,status-report}/...` | `api/public/share/*` | `publicToken` fields | Creating: record Edit | Online payment, quote response | Anyone with the link can view | `customer-experience/shared-links` |
| Inspection quote request | Customer selects failed/attention items on the inspection link and asks for a quote | VERIFIED | Customer | `/share/inspection/...` | `api/public/forms/inspection-quote-request` | `InspectionQuoteRequest` | Public link | Dashboard | — | `tutorials/inspection-to-quote` |
| Status reports | Video/title/message update for the customer, sent by SMS, email or Telegram; link expiry; customer feedback | VERIFIED | Yes | Work order → **Status Reports** tab | `features/status-reports` | `StatusReport` | Work Orders → Edit | Messaging | Video transcoding may be unavailable on the host; untranscoded files keep their type | `customer-experience/job-status-updates` |
| Notify customer | Send status/invoice notification by SMS or email from a work order | VERIFIED | Yes | Work order **Notify**, status change prompt | `lib/notify-customer.ts` | — | — | Email/SMS set-up | — | `customer-experience/customer-notifications` |
| Customer portal (logged-in) | Customers sign in (magic link or SMS code) to see vehicles, invoices, quotes, inspections, request service | NOT IMPLEMENTED in current build | **No** | No `/portal` page in `src/app`; no Settings → Customer Portal page | Auth API routes exist (`api/public/portal/[orgId]/auth/*`), strings exist | `CustomerSession`, `CustomerMagicLink`, `CustomerSmsCode`, `ServiceRequest` | — | Share links link to a portal URL that has no page | Advertised on website and pricing (SOT-001) | `customer-experience/customer-portal` (status page) |
| Service requests | Requests from customers via portal | UNVERIFIED | No entry point without portal UI | Customer → Requests tab, dashboard card | — | `ServiceRequest` | — | Portal | Depends on SOT-001 | Mentioned as pending |
| Messages inbox | Unified conversations across SMS, WhatsApp, Telegram; scheduled tab | VERIFIED | Yes | `/messages` | `features/messaging` | `SmsMessage`, `WhatsappMessage`, `TelegramMessage` | Customers → View | Providers | — | `customer-experience/messages` |
| SMS | Two-way SMS through the workshop's own Twilio, Vonage or Telnyx account; test SMS; inbound webhook | VERIFIED | Plan: sms | Settings → Providers → SMS | `lib/sms.ts`, `api/webhooks/sms/*` | `SmsMessage` | Settings → Edit | — | Website says "10¢ per SMS"; the code uses the workshop's own provider account (SOT-004) | `customer-experience/sms` |
| WhatsApp | Two-way WhatsApp via Meta or Twilio adapters; approved template for messages outside the 24-hour window; media | VERIFIED | Plan: whatsapp | Settings → Providers → WhatsApp; `/whatsapp` | `lib/whatsapp`, `api/webhooks/whatsapp/*` | `WhatsappMessage` | Settings → Edit | — | Requires a WhatsApp Business account with the provider | `customer-experience/whatsapp` |
| Telegram | Two-way Telegram via the workshop's own bot (@BotFather token); webhook set automatically | VERIFIED | Plan: telegram | Settings → Providers → Telegram; `/telegram` | `lib/telegram.ts`, `api/webhooks/telegram/*` | `TelegramMessage`, `Customer.telegramChatId` | Settings → Edit | — | Customer must start a chat with the bot | `customer-experience/telegram` |
| Email sending | Platform default sender, or the workshop's own SMTP, Resend, Postmark, Mailgun, SendGrid or Amazon SES | VERIFIED | Yes | Settings → Providers → Email | `lib/email.ts` | `AppSetting` | Settings → Edit | — | — | `customer-experience/customer-notifications` |
| Scheduled messages | One-off or repeating (daily…yearly) message by email, SMS, WhatsApp, Telegram or in-app note | VERIFIED | Yes | Messages → Scheduled; calendar **Schedule message** | `features/scheduled-messages`, cron | `ScheduledMessage` | — | Providers | Sent by the scheduled-jobs runner | `customer-experience/automated-reminders` |
| Reminders | Due date and/or mileage reminders on a vehicle, customer or the workshop; notify **staff** in-app and/or by email | VERIFIED | Yes | `/reminders`; vehicle page | cron `reminder-alerts` | `Reminder` | Vehicles | Calendar | Reminders alert **owners/admins**, not the customer (SOT-005) | `customer-experience/automated-reminders` |
| In-app notifications | Notification bell (quote responses, requests, low stock, reminders) | VERIFIED | Yes | Header bell | `features/notifications` | `Notification` | — | — | Live updates are per server process | `administration/notifications` |
| Alerts settings | Service-request email alerts; low-stock alerts | VERIFIED | Yes | Settings → Alerts | — | `AppSetting` | Settings → Edit | — | Service-request alerts depend on the portal | `administration/notifications` |

## 7. Administration, data and platform

| Feature | Description | Status | User-facing | Route / UI | API / server | Model | Permissions | Related | Known limitations | Docs |
|---|---|---|---|---|---|---|---|---|---|---|
| Company details | Logo, name, organisation number, phone, email, address | VERIFIED | Yes | Settings → Company | settings | `AppSetting` | Settings → Edit | Invoices | Field is "Organization Number", not "ABN" | `administration/organisation-settings` |
| Workshop defaults | Default technician, labour rate, units (metric/imperial), stock unit, week start, work day hours, warranty defaults | VERIFIED | Yes | Settings → Workshop | settings | `AppSetting` | Settings → Edit | — | — | `administration/organisation-settings` |
| Audit log | Record of changes across the workshop | VERIFIED | Yes | `/audit-log` | `lib/audit.ts` | `AuditLog` | Settings (sidebar gated on Settings) | Webhooks | Old entries cleaned up by a scheduled job (retention period not confirmed) | `administration/audit-logs` |
| Data export (backup) | Zip of selected categories incl. uploaded files | VERIFIED | Yes | Settings → Data | `api/protected/backup/export` | — | Settings → Edit | — | Large workshops: export builds the whole archive in memory (known limit §2) | `administration/data-management` |
| Data import (restore) | Restore a WRMS backup (.zip v2 / .json v1) — **replaces all existing data** | VERIFIED | Yes | Settings → Data | `api/protected/backup/import` | — | Settings → Edit | — | Destructive | `administration/data-management` |
| Import from Invoice Ninja / LubeLog | Migration imports | PARTIALLY VERIFIED | Yes | Settings → Data | `import-invoice-ninja`, `import-lubelog` | — | Settings → Edit | — | Field mapping not verified | `getting-started/data-import` |
| Subscription & billing | Plans Starter/Small/Team/Large (AUD), monthly or annual, extra users, Stripe checkout and billing portal | VERIFIED | Cloud only | Settings → Subscription | `api/protected/subscription/*` | `Subscription` | Owner/Admin or Settings → Edit | Stripe | Plan tiers differ only in limits in code, not features (SOT-007) | `administration/subscription` |
| Outgoing webhooks | Signed HTTP POST on events; retries; auto-disable after 20 failures; test ping | VERIFIED | Plan: api | Settings → Webhooks | `features/webhooks` | `Webhook`, `WebhookDelivery` | Settings → Edit | Audit log | Sample payloads in the UI use values that do not match real statuses (SOT-008) | `developer/webhooks` |
| Public REST API | Customer-callable API with keys | NOT IMPLEMENTED | No | `api/v1` contains only cron and health | — | — | — | — | Website/pricing say "API access" (SOT-003) | `developer` (status stated) |
| Support request | In-app support form | VERIFIED | Yes (when enabled) | Settings → Support | `api/protected/support` | — | — | — | Shown only when support is configured | `resources/support` |
| Scheduled jobs | Scheduled messages, webhook deliveries, recurring invoices, report schedules, low-stock alerts, reminder alerts, subscription checks, clean-ups | INTERNAL ONLY | Indirect | — | `lib/cron/jobs.ts` | `JobLease` | — | — | Depend on production scheduling configuration | Effects documented; mechanism not |
| Health endpoint, CSP report, backup heartbeat, file serving | Operational endpoints | INTERNAL ONLY | No | `/api/health` etc. | — | — | — | — | — | Not documented |
| Self-hosted edition | Run WRMS Pro on your own server | NOT IMPLEMENTED (as a product) | No | — | Docker files exist for WRMS Pro's own deployment | — | — | — | README: "there is no self-hosted edition"; website offers it (SOT-002) | Not documented as available |
| Blog, pricing, contact, legal pages | Marketing site | INTERNAL ONLY (marketing) | Public | `/`, `/pricing`, `/blog` | — | — | — | — | — | Not documented |

## 8. Totals

| Status | Count (rows above) |
|---|---|
| VERIFIED | 86 |
| PARTIALLY VERIFIED | 5 |
| UNVERIFIED | 2 |
| NOT IMPLEMENTED | 5 |
| INTERNAL ONLY | 4 |

Only VERIFIED behaviour is written as confirmed functionality on the documentation site. PARTIALLY VERIFIED pages carry a visible "Partially verified" badge and an inline *Pending product confirmation* callout naming the Source-of-Truth entry. NOT IMPLEMENTED features appear only where a reader would otherwise look for them, stated plainly as not available.
