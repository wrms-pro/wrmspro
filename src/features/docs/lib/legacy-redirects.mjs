/**
 * Documentation paths the WRMS Pro application already links to (its in-app
 * "Read more" links: `docsMap` in src/components/page-header.tsx and the
 * `docsUrl()` call sites), mapped to where that content lives on this site.
 *
 * The app hides those links until its docs are published. Keeping this map
 * means none of them 404 once they are switched on — here during review, and
 * in WRMS Pro after integration (see docs/FUTURE_WRMS_INTEGRATION_PLAN.md).
 */
export const LEGACY_DOC_REDIRECTS = {
  '/docs/features/dashboard': '/docs/workshop/dashboard',
  '/docs/features/customers': '/docs/workshop/customers',
  '/docs/features/vehicles': '/docs/workshop/vehicles',
  '/docs/features/work-orders': '/docs/workshop/work-orders',
  '/docs/features/calendar': '/docs/workshop/scheduling',
  '/docs/features/inspections': '/docs/workshop/inspections',
  '/docs/features/reports': '/docs/workshop/reports',
  '/docs/features/tire-hotel': '/docs/workshop/tyre-hotel',
  '/docs/features/status-reports': '/docs/customer-experience/job-status-updates',
  '/docs/features/messages': '/docs/customer-experience/messages',
  '/docs/features/reminders': '/docs/customer-experience/automated-reminders',
  '/docs/features/portal': '/docs/customer-experience/customer-portal',
  '/docs/features/inventory': '/docs/inventory',
  '/docs/features/low-stock-alerts': '/docs/inventory/low-stock',
  '/docs/features/quotes': '/docs/billing/quotes',
  '/docs/features/invoices': '/docs/billing/invoices',
  '/docs/features/recurring-invoices': '/docs/billing/recurring-invoices',
  '/docs/configuration/work-orders/work-board': '/docs/workshop/work-board',
  '/docs/configuration/work-orders/labor-presets': '/docs/workshop/labor-presets',
  '/docs/configuration/work-orders/technician-assignment': '/docs/workshop/technicians',
  '/docs/configuration/predicted-maintenance': '/docs/workshop/service-history',
  '/docs/configuration/payment-providers': '/docs/billing/payments',
  '/docs/configuration/tax': '/docs/billing/gst-tax',
  '/docs/configuration/invoice-numbering': '/docs/billing/invoice-settings',
  '/docs/configuration/templates': '/docs/billing/invoice-settings',
  '/docs/configuration/custom-fields': '/docs/administration/custom-fields',
  '/docs/configuration/backup-and-restore': '/docs/administration/data-management',
  '/docs/configuration/team': '/docs/administration/users',
  '/docs/configuration/subscription': '/docs/administration/subscription',
  '/docs/configuration/workshop-profile': '/docs/administration/organisation-settings',
  '/docs/configuration/localization': '/docs/administration/organisation-settings',
  '/docs/security/audit-logging': '/docs/administration/audit-logs',
  '/docs/security/passkeys-and-2fa': '/docs/administration/security',
  '/docs/integrations/ai': '/docs/administration/ai-assistant',
  '/docs/integrations/email': '/docs/customer-experience/customer-notifications',
  '/docs/integrations/sms': '/docs/customer-experience/sms',
  '/docs/integrations/telegram': '/docs/customer-experience/telegram',
  '/docs/integrations/webhooks': '/docs/developer/webhooks',
  '/docs/installation': '/docs/administration/install-app',
  '/docs/integrations/whatsapp': '/docs/customer-experience/whatsapp',
  '/docs/tutorials/migrate-customers': '/docs/getting-started/data-import',
};
