# WRMS Pro — Screenshot Plan

Generated from the `<Screenshot>` tags in `content/docs`: **39 placed, 24 still required**. Required ones are hidden on the live site; they show as placeholders only when running locally.

## How screenshots are captured

- From the current WRMS Pro application, in a demo Australian workshop ("Harbour City Motors", Granville NSW) on a local test database: NSW regos, AUD, 10% GST with an ABN. No real customer data.
- Desktop 1440 × 900, light theme; phone 390 × 844 at 2× (saved 780 × 1688). WebP, quality 85, in `public/docs/screenshots/<section>/`.
- Local-only artefacts are removed before capture: the Next.js development badge and the Cloudflare test widget. Where a screen shows a local address it is shown as `https://www.wrmspro.com.au`.
- Each screenshot sits directly after the step it illustrates, with alt text and a caption. `src/__tests__/docs/docs-links.test.ts` fails if an image file is missing or has no alt text.

| # | Page | Screen | Device | Status | File |
|---|---|---|---|---|---|
| 1 | [Audit log](/docs/administration/audit-logs) | Audit log with filters | Desktop | Required | — |
| 2 | [Email templates](/docs/administration/email-templates) | Settings → Email templates | Desktop | Captured | wrms-email-templates.webp |
| 3 | [Install the app](/docs/administration/install-app) | WRMS Pro on a phone, bottom navigation | Mobile | Required | — |
| 4 | [Apps & API](/docs/administration/integrations) | Settings → Apps & API | Desktop | Captured | wrms-apps-and-api.webp |
| 5 | [Notifications](/docs/administration/notifications) | Settings → Alerts | Desktop | Captured | wrms-alerts-settings.webp |
| 6 | [Organisation settings](/docs/administration/organisation-settings) | Settings → Localization | Desktop | Captured | wrms-localization.webp |
| 7 | [Roles and permissions](/docs/administration/roles-and-permissions) | Settings → Roles & Permissions | Desktop | Captured | wrms-roles.webp |
| 8 | [Subscription and plans](/docs/administration/subscription) | Settings → Subscription with the plan cards | Desktop | Captured | wrms-subscription.webp |
| 9 | [Users](/docs/administration/users) | Settings → Team | Desktop | Captured | wrms-team.webp |
| 10 | [Billing workflow](/docs/billing/billing-workflow) | Billing history with Paid / Partial / Unpaid filters | Desktop | Captured | wrms-billing-history.webp |
| 11 | [GST and tax](/docs/billing/gst-tax) | Settings → Tax with GST at 10% | Desktop | Captured | wrms-tax-settings.webp |
| 12 | [Invoice settings](/docs/billing/invoice-settings) | Settings → Invoice, General tab | Desktop | Captured | wrms-invoice-settings.webp |
| 13 | [Invoices](/docs/billing/invoices) | Share Invoice dialog | Desktop | Captured | wrms-share-invoice.webp |
| 14 | [Invoices](/docs/billing/invoices) | Invoice Dates Expired prompt | Desktop | Captured | wrms-invoice-dates-expired.webp |
| 15 | [Payments](/docs/billing/payments) | Work order: Record Payment | Desktop | Captured | wrms-record-payment.webp |
| 16 | [Quote approval](/docs/billing/quote-approval) | Shared quote on a phone, with Accept Quote and Request Changes | Mobile | Required | — |
| 17 | [Quotes](/docs/billing/quotes) | Quote detail page with parts and labour | Desktop | Captured | wrms-quote-detail.webp |
| 18 | [Customer notifications](/docs/customer-experience/customer-notifications) | Notify customer dialog after a status change | Desktop | Required | — |
| 19 | [Customer portal](/docs/customer-experience/customer-portal) | Customer portal dashboard | Desktop | Captured | wrms-portal-dashboard.webp |
| 20 | [Customer portal](/docs/customer-experience/customer-portal) | Settings → Customer Portal | Desktop | Captured | wrms-portal-settings.webp |
| 21 | [Customer portal](/docs/customer-experience/customer-portal) | Customer portal sign-in page | Desktop | Captured | wrms-portal-login.webp |
| 22 | [Customer portal](/docs/customer-experience/customer-portal) | Customer portal: vehicle history | Desktop | Captured | wrms-portal-vehicle-history.webp |
| 23 | [Customer portal](/docs/customer-experience/customer-portal) | Customer portal: Request Service form | Desktop | Captured | wrms-portal-request-service.webp |
| 24 | [Customer portal](/docs/customer-experience/customer-portal) | Customer portal on a phone | Mobile | Captured | wrms-portal-dashboard-mobile.webp |
| 25 | [Job status updates](/docs/customer-experience/job-status-updates) | New status report with video, on a tablet | Mobile | Required | — |
| 26 | [Messages](/docs/customer-experience/messages) | Messages inbox with a conversation open | Desktop | Required | — |
| 27 | [Online booking](/docs/customer-experience/online-booking) | Online booking page | Desktop | Captured | wrms-online-booking.webp |
| 28 | [Online booking](/docs/customer-experience/online-booking) | Settings → Inspection reminders | Desktop | Captured | wrms-inspection-reminders.webp |
| 29 | [Share links](/docs/customer-experience/shared-links) | Shared invoice on a phone | Mobile | Captured | wrms-shared-invoice-mobile.webp |
| 30 | [SMS](/docs/customer-experience/sms) | Settings → Providers → SMS | Desktop | Required | — |
| 31 | [WhatsApp](/docs/customer-experience/whatsapp) | Settings → Providers → WhatsApp set-up steps | Desktop | Required | — |
| 32 | [Webhooks](/docs/developer/webhooks) | Settings → Webhooks: webhook created, signing secret shown once | Desktop | Required | — |
| 33 | [Account setup](/docs/getting-started/account-setup) | Sign-up form | Desktop | Captured | wrms-sign-up.webp |
| 34 | [Data import](/docs/getting-started/data-import) | Import Customers dialog with duplicate handling | Desktop | Required | — |
| 35 | [First steps checklist](/docs/getting-started/first-steps-checklist) | Dashboard: Getting started card | Desktop | Required | — |
| 36 | [Workshop setup](/docs/getting-started/workshop-setup) | Onboarding: choose Explore Demo or Clean Slate | Desktop | Required | — |
| 37 | [Workshop setup](/docs/getting-started/workshop-setup) | Settings → Company | Desktop | Captured | wrms-settings-company.webp |
| 38 | [Inventory overview](/docs/inventory/index) | Inventory list | Desktop | Captured | wrms-inventory-overview.webp |
| 39 | [Parts](/docs/inventory/parts) | Inventory: Add New Part form | Desktop | Required | — |
| 40 | [Purchase orders](/docs/inventory/purchase-orders) | Receive goods dialog on a purchase order | Desktop | Required | — |
| 41 | [Stock management](/docs/inventory/stock-management) | Scanned Part dialog on a phone | Mobile | Required | — |
| 42 | [Stock movements](/docs/inventory/stock-movements) | Part stock history | Desktop | Captured | wrms-part-detail.webp |
| 43 | [Customer → vehicle → work order](/docs/tutorials/customer-vehicle-work-order) | Select Vehicle for Work Order: Add New Vehicle with new customer | Desktop | Required | — |
| 44 | [Inspection → quote](/docs/tutorials/inspection-to-quote) | Completed inspection with Create quote action | Desktop | Required | — |
| 45 | [Purchase order → inventory](/docs/tutorials/purchase-order-to-stock) | Purchase order in Partial status with outstanding quantities | Desktop | Captured | wrms-purchase-order-partial.webp |
| 46 | [Quote → approval → work order](/docs/tutorials/quote-to-work-order) | Convert Quote to Work Order dialog | Desktop | Required | — |
| 47 | [Sharing documents with customers](/docs/tutorials/sharing-with-customers) | Shared quote as the customer sees it, with workshop branding | Mobile | Required | — |
| 48 | [Work order → invoice → payment](/docs/tutorials/work-order-to-payment) | Work order Invoice Summary showing Paid and Balance Due | Desktop | Captured | wrms-record-payment.webp |
| 49 | [Customers](/docs/workshop/customers) | Customer detail page with Vehicles tab | Desktop | Captured | wrms-customer-detail.webp |
| 50 | [Dashboard](/docs/workshop/dashboard) | Dashboard with default cards | Desktop | Captured | wrms-dashboard.webp |
| 51 | [Inspections](/docs/workshop/inspections) | Inspection in progress on a phone | Mobile | Required | — |
| 52 | [Inspections](/docs/workshop/inspections) | Inspection template builder | Desktop | Required | — |
| 53 | [Reports](/docs/workshop/reports) | Reports: Revenue tab with date range | Desktop | Captured | wrms-reports.webp |
| 54 | [Scheduling](/docs/workshop/scheduling) | Calendar month view with filters | Desktop | Required | — |
| 55 | [Service history](/docs/workshop/service-history) | Vehicle page: service history list | Desktop | Captured | wrms-vehicle-detail.webp |
| 56 | [Technicians and work bays](/docs/workshop/technicians) | Work order: Time on this job panel, clocked on | Desktop | Captured | wrms-work-order-detail.webp |
| 57 | [Timesheets](/docs/workshop/timesheets) | Timesheets: overview for this week | Desktop | Captured | wrms-timesheets-overview.webp |
| 58 | [Tyre hotel](/docs/workshop/tyre-hotel) | Tire Hotel: Check in tires dialog | Desktop | Required | — |
| 59 | [Vehicles](/docs/workshop/vehicles) | Vehicle detail page | Desktop | Captured | wrms-vehicle-detail.webp |
| 60 | [Work Board](/docs/workshop/work-board) | Work Board, week view, a column per technician | Desktop | Captured | wrms-work-board.webp |
| 61 | [Work Board](/docs/workshop/work-board) | Work Board presenter view | Desktop | Required | — |
| 62 | [Work orders](/docs/workshop/work-orders) | Work orders list | Desktop | Captured | wrms-work-orders-list.webp |
| 63 | [Work orders](/docs/workshop/work-orders) | Work order detail page (Details tab) | Desktop | Captured | wrms-work-order-detail.webp |

## Still required

| Screen | Page | Why not yet |
|---|---|---|
| Audit log with filters | Audit log | The local audit log holds test sign-in failures and test names; capture on a clean demo workshop. |
| WRMS Pro on a phone, bottom navigation | Install the app | Needs the installed app on a phone. |
| Shared quote on a phone, with Accept Quote and Request Changes | Quote approval | Dialog or detail capture for the next pass. |
| Notify customer dialog after a status change | Customer notifications | Needs a configured email or SMS provider to show the notify options. |
| New status report with video, on a tablet | Job status updates | Needs a camera recording. |
| Messages inbox with a conversation open | Messages | Needs an SMS or WhatsApp provider with real message threads. |
| Settings → Providers → SMS | SMS | Shows provider credential fields; capture with a throwaway demo account only. |
| Settings → Providers → WhatsApp set-up steps | WhatsApp | As above. |
| Settings → Webhooks: webhook created, signing secret shown once | Webhooks | Shows a signing secret; capture with a throwaway webhook. |
| Import Customers dialog with duplicate handling | Data import | Needs a sample import file. |
| Dashboard: Getting started card | First steps checklist | Covered by the dashboard screenshot; a close-up is optional. |
| Onboarding: choose Explore Demo or Clean Slate | Workshop setup | Needs a brand-new account going through onboarding. |
| Inventory: Add New Part form | Parts | Dialog or detail capture for the next pass. |
| Receive goods dialog on a purchase order | Purchase orders | Dialog or detail capture for the next pass. |
| Scanned Part dialog on a phone | Stock management | Needs a phone camera scan. |
| Select Vehicle for Work Order: Add New Vehicle with new customer | Customer → vehicle → work order | Dialog or detail capture for the next pass. |
| Completed inspection with Create quote action | Inspection → quote | Needs a completed inspection in the demo workshop. |
| Convert Quote to Work Order dialog | Quote → approval → work order | Dialog or detail capture for the next pass. |
| Shared quote as the customer sees it, with workshop branding | Sharing documents with customers | Dialog or detail capture for the next pass. |
| Inspection in progress on a phone | Inspections | Needs an inspection in progress. |
| Inspection template builder | Inspections | Dialog or detail capture for the next pass. |
| Calendar month view with filters | Scheduling | Dialog or detail capture for the next pass. |
| Tire Hotel: Check in tires dialog | Tyre hotel | The tyre hotel is switched off in the demo workshop. |
| Work Board presenter view | Work Board | Dialog or detail capture for the next pass. |
