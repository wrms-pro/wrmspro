'use client'

import { Fragment } from 'react'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { ThemeToggle } from '@/components/theme-toggle'
import { Search } from 'lucide-react'
import { QuickCreateMenu } from '@/components/quick-create-menu'
import { DocsLink } from '@/components/docs-link'
import { RunningClockIndicator } from '@/components/running-clock-indicator'

function SearchTrigger() {
  const t = useTranslations('navigation')
  return (
    <button
      type="button"
      className="hidden h-9 w-64 cursor-pointer items-center gap-2 rounded-lg border border-border/50 bg-muted/40 px-3 text-sm text-muted-foreground transition-all duration-200 hover:bg-muted/80 hover:border-brand/40 hover:text-foreground hover:shadow-[0_2px_10px_rgba(var(--brand-rgb),0.05)] sm:flex"
      onClick={() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))
      }}
    >
      <Search className="h-4 w-4" />
      <span className="flex-1 text-left font-medium">{t('search')}</span>
      <kbd className="rounded-md border border-border/50 bg-background/80 px-2 py-0.5 text-[10px] font-bold text-muted-foreground shadow-sm">
        {t('shortcut')}
      </kbd>
    </button>
  )
}

/**
 * `key` is looked up in navigation.breadcrumbs, unless `from` says the label is
 * the sidebar's own (navigation.sidebar) or a settings page's menu title
 * (settings nav.items.<key>.title) -- the names people already see in the
 * menus, in every language, with no second copy to keep in step.
 */
type BreadcrumbSegment = { key: string; href?: string; from?: 'sidebar' | 'settings' }

/** Settings pages by URL slug -> their key in the settings menu. */
const SETTINGS_PAGES: Record<string, string> = {
  roles: 'roles',
  localization: 'localization',
  support: 'support',
  'price-lists': 'priceLists',
  providers: 'providers',
  'email-templates': 'emailTemplates',
  'inspection-reminders': 'inspectionReminders',
  alerts: 'alerts',
  'report-schedule': 'reportSchedule',
  integrations: 'integrations',
  blog: 'blog',
  ai: 'integrations',
  webhooks: 'webhooks',
  install: 'install',
  license: 'license',
}

/**
 * Pages that have a documentation page of their own, so the header can offer a
 * "Read more" link straight to it. The docs site resolves the reader's language
 * itself, so these stay locale-free.
 */
const docsMap: Record<string, string> = {
  '/work-orders': '/docs/workshop/work-orders',
  '/inventory': '/docs/inventory',
  '/messages': '/docs/customer-experience/messages',
  '/reminders': '/docs/customer-experience/automated-reminders',
  // No anchor: heading slugs are translated, so an English one would not match
  // on a localized page.
  '/observations': '/docs/workshop/work-orders',
  '/billing/recurring': '/docs/billing/recurring-invoices',
  '/settings/templates': '/docs/billing/invoice-settings',
  '/calendar': '/docs/workshop/scheduling',
  '/customers': '/docs/workshop/customers',
  '/vehicles': '/docs/workshop/vehicles',
  '/quotes': '/docs/billing/quotes',
  '/billing': '/docs/billing/invoices',
  '/inspections': '/docs/workshop/inspections',
  '/reports': '/docs/workshop/reports',
  '/work-board': '/docs/workshop/work-board',
  '/labor-presets': '/docs/workshop/labor-presets',
  '/audit-log': '/docs/administration/audit-logs',
  '/settings/team': '/docs/administration/users',
  '/settings/customer-portal': '/docs/customer-experience/customer-portal',
  '/settings/email': '/docs/customer-experience/customer-notifications',
  '/settings/sms': '/docs/customer-experience/sms',
  '/settings/webhooks': '/docs/developer/webhooks',
  '/settings/subscription': '/docs/administration/subscription',
  '/': '/docs/workshop/dashboard',
  '/settings/company': '/docs/administration/organisation-settings',
  '/settings/workshop': '/docs/administration/organisation-settings',
  '/settings/localization': '/docs/administration/organisation-settings',
  '/settings/appearance': '/docs/administration/organisation-settings',
  '/settings/tax': '/docs/billing/gst-tax',
  '/settings/invoice': '/docs/billing/invoice-settings',
  '/settings/payment': '/docs/billing/payments',
  '/settings/custom-fields': '/docs/administration/custom-fields',
  '/settings/maintenance': '/docs/workshop/service-history',
  '/settings/data': '/docs/administration/data-management',
  '/settings/alerts': '/docs/inventory/low-stock',
  '/settings/ai': '/docs/administration/ai-assistant',
  '/settings/telegram': '/docs/customer-experience/telegram',
  '/telegram': '/docs/customer-experience/telegram',
  '/settings/report-schedule': '/docs/workshop/reports',
  '/settings/account': '/docs/administration/security',
  '/sales': '/docs/workshop/work-orders',
  '/tire-hotel': '/docs/workshop/tyre-hotel',
  '/tire-hotel/storage': '/docs/workshop/tyre-hotel',
  '/tire-hotel/forecast': '/docs/workshop/tyre-hotel',
  '/settings/tire-hotel': '/docs/workshop/tyre-hotel',
}

const breadcrumbMap: Record<string, BreadcrumbSegment[]> = {
  '/': [{ key: 'dashboard' }],
  '/dashboard': [{ key: 'dashboard' }],
  '/calendar': [{ key: 'calendar', from: 'sidebar' }],
  '/inspections': [{ key: 'inspections', from: 'sidebar' }],
  '/messages': [{ key: 'messages', from: 'sidebar' }],
  '/labor-presets': [{ key: 'laborPresets' }],
  '/telegram': [{ key: 'telegram' }],
  '/whatsapp': [{ key: 'whatsapp' }],
  '/billing/recurring': [{ key: 'billing', href: '/billing' }, { key: 'billingHistory' }],
  '/inventory/suppliers': [
    { key: 'inventory', href: '/inventory' },
    { key: 'suppliers', from: 'sidebar' },
  ],
  '/inventory/purchase-orders': [
    { key: 'inventory', href: '/inventory' },
    { key: 'purchaseOrders', from: 'sidebar' },
  ],
  '/vehicles': [{ key: 'vehicles', href: '/vehicles' }, { key: 'allVehicles' }],
  '/customers': [{ key: 'customers', href: '/customers' }, { key: 'allCustomers' }],
  '/work-orders': [{ key: 'workOrders', href: '/work-orders' }, { key: 'allWorkOrders' }],
  '/quotes': [{ key: 'quotes', href: '/quotes' }, { key: 'allQuotes' }],
  '/billing': [{ key: 'billing', href: '/billing' }, { key: 'billingHistory' }],
  '/inventory': [{ key: 'inventory', href: '/inventory' }, { key: 'allParts' }],
  '/reports': [{ key: 'reports', href: '/reports' }, { key: 'reports' }],
  '/reminders': [{ key: 'reminders', href: '/reminders' }, { key: 'allReminders' }],
  '/work-board': [{ key: 'workBoard' }],
  '/work-board/presenter': [{ key: 'workBoard', href: '/work-board' }, { key: 'presenter' }],
  '/admin': [{ key: 'adminOverview' }],
  '/admin/users': [{ key: 'admin', href: '/admin' }, { key: 'users' }],
  '/admin/organizations': [{ key: 'admin', href: '/admin' }, { key: 'organizations' }],
  '/admin/settings': [{ key: 'admin', href: '/admin' }, { key: 'settings' }],
  '/settings': [{ key: 'settings' }],
  '/settings/company': [{ key: 'settings', href: '/settings' }, { key: 'company' }],
  '/settings/account': [{ key: 'settings', href: '/settings' }, { key: 'account' }],
  '/settings/custom-fields': [{ key: 'settings', href: '/settings' }, { key: 'customFields' }],
  '/settings/templates': [{ key: 'settings', href: '/settings' }, { key: 'templates' }],
  '/settings/team': [{ key: 'settings', href: '/settings' }, { key: 'team' }],
  '/settings/invoice': [{ key: 'settings', href: '/settings' }, { key: 'invoice' }],
  '/settings/payment': [{ key: 'settings', href: '/settings' }, { key: 'payment' }],
  '/settings/tax': [{ key: 'settings', href: '/settings' }, { key: 'tax' }],
  '/settings/workshop': [{ key: 'settings', href: '/settings' }, { key: 'workshop' }],
  '/settings/appearance': [{ key: 'settings', href: '/settings' }, { key: 'appearance' }],
  '/settings/email': [{ key: 'settings', href: '/settings' }, { key: 'email' }],
  '/settings/sms': [{ key: 'settings', href: '/settings' }, { key: 'sms' }],
  '/settings/about': [{ key: 'settings', href: '/settings' }, { key: 'about' }],
  '/settings/data': [{ key: 'settings', href: '/settings' }, { key: 'data' }],
  '/settings/subscription': [{ key: 'settings', href: '/settings' }, { key: 'subscription' }],
  '/settings/maintenance': [{ key: 'settings', href: '/settings' }, { key: 'maintenance' }],
  '/settings/customer-portal': [{ key: 'settings', href: '/settings' }, { key: 'customerPortal' }],
  '/ai': [{ key: 'aiAssistant' }],
  '/audit-log': [{ key: 'auditLog' }],
  '/timesheets': [{ key: 'timesheets' }],
  '/observations': [{ key: 'observations' }],
  '/tire-hotel': [{ key: 'tireHotel', href: '/tire-hotel' }, { key: 'allTireSets' }],
  '/tire-hotel/storage': [{ key: 'tireHotel', href: '/tire-hotel' }, { key: 'tireStorage' }],
  '/tire-hotel/forecast': [{ key: 'tireHotel', href: '/tire-hotel' }, { key: 'tireForecast' }],
  '/settings/tire-hotel': [{ key: 'settings', href: '/settings' }, { key: 'tireHotel' }],
}

export function PageHeader() {
  const pathname = usePathname()
  const t = useTranslations('navigation.breadcrumbs')
  const tn = useTranslations('navigation')
  const ts = useTranslations('settings')
  const label = (segment: BreadcrumbSegment) =>
    segment.from === 'sidebar'
      ? tn(`sidebar.${segment.key}`)
      : segment.from === 'settings'
        ? ts(`nav.items.${segment.key}.title`)
        : t(segment.key)

  // A set's own page is still the tire hotel, and somebody reading a set is
  // as likely to want the manual as somebody reading the list.
  const docsHref =
    docsMap[pathname] ??
    (/^\/tire-hotel\/[^/]+$/.test(pathname) ? '/docs/workshop/tyre-hotel' : undefined)

  // Match exact route first
  let segments = breadcrumbMap[pathname]

  if (!segments) {
    // /tire-hotel/[id]
    if (/^\/tire-hotel\/[^/]+$/.test(pathname)) {
      segments = [{ key: 'tireHotel', href: '/tire-hotel' }, { key: 'tireSetDetails' }]
    }
    // /quotes/[id]/edit
    else if (/^\/quotes\/[^/]+\/edit$/.test(pathname)) {
      const quoteId = pathname.split('/')[2]
      segments = [
        { key: 'quotes', href: '/quotes' },
        { key: 'quoteDetails', href: `/quotes/${quoteId}` },
        { key: 'edit' },
      ]
    }
    // /quotes/[id]
    else if (/^\/quotes\/[^/]+$/.test(pathname)) {
      segments = [{ key: 'quotes', href: '/quotes' }, { key: 'quoteDetails' }]
    }
    // /vehicles/[id]/service/new
    else if (/^\/vehicles\/[^/]+\/service\/new$/.test(pathname)) {
      const vehicleId = pathname.split('/')[2]
      segments = [
        { key: 'vehicles', href: '/vehicles' },
        { key: 'vehicleDetails', href: `/vehicles/${vehicleId}` },
        { key: 'newServiceRecord' },
      ]
    }
    // /vehicles/[id]/service/[serviceId]
    else if (/^\/vehicles\/[^/]+\/service\/[^/]+$/.test(pathname)) {
      segments = [{ key: 'vehicles', href: '/vehicles' }, { key: 'serviceDetails' }]
    }
    // /vehicles/[id]
    else if (pathname.startsWith('/vehicles/')) {
      segments = [{ key: 'vehicles', href: '/vehicles' }, { key: 'vehicleDetails' }]
    }
    // /customers/[id]
    else if (pathname.startsWith('/customers/')) {
      segments = [{ key: 'customers', href: '/customers' }, { key: 'customerDetails' }]
    }
    // /inventory/purchase-orders/[id]
    else if (/^\/inventory\/purchase-orders\/[^/]+$/.test(pathname)) {
      segments = [
        { key: 'inventory', href: '/inventory' },
        { key: 'purchaseOrders', href: '/inventory/purchase-orders', from: 'sidebar' },
      ]
    }
    // /inventory/[id]
    else if (/^\/inventory\/[^/]+$/.test(pathname)) {
      segments = [{ key: 'inventory', href: '/inventory' }, { key: 'allParts' }]
    }
    // /inspections/[id]
    else if (/^\/inspections\/[^/]+$/.test(pathname)) {
      segments = [{ key: 'inspections', href: '/inspections', from: 'sidebar' }]
    }
    // /settings/<page> not listed above: its title from the settings menu.
    // These used to fall through to "Home".
    else if (SETTINGS_PAGES[pathname.split('/')[2] ?? ''] && pathname.startsWith('/settings/')) {
      segments = [
        { key: 'settings', href: '/settings' },
        { key: SETTINGS_PAGES[pathname.split('/')[2]], from: 'settings' },
      ]
    } else {
      segments = [{ key: 'home' }]
    }
  }

  return (
    <>
      <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-3 bg-background/80 backdrop-blur-2xl border-b border-border/40 px-6 transition-all">
        <SidebarTrigger className="-ml-2 hover:bg-brand/10 hover:text-brand-text transition-colors" />
        <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
        <Breadcrumb>
          <BreadcrumbList>
            {segments.map((segment, i) => {
              const isLast = i === segments.length - 1
              if (isLast) {
                return (
                  <BreadcrumbItem key={i}>
                    {/* A trail of one is not a trail. Pages that sit at the
                        top level get their crumb styled as the page title. */}
                    <BreadcrumbPage
                      className={segments.length === 1 ? 'text-base font-semibold' : undefined}
                    >
                      {label(segment)}
                    </BreadcrumbPage>
                  </BreadcrumbItem>
                )
              }
              return (
                <Fragment key={i}>
                  <BreadcrumbItem className="hidden md:block">
                    {segment.href ? (
                      <BreadcrumbLink href={segment.href}>{label(segment)}</BreadcrumbLink>
                    ) : (
                      <BreadcrumbPage>{label(segment)}</BreadcrumbPage>
                    )}
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="hidden md:block" />
                </Fragment>
              )
            })}
          </BreadcrumbList>
        </Breadcrumb>
        <div className="ml-auto flex items-center gap-2">
          {/* On a phone the sidebar, and the clock in its footer, is a drawer
              nobody opens mid-job. The same clock sits here instead. */}
          <div className="md:hidden">
            <RunningClockIndicator variant="compact" />
          </div>
          <ThemeToggle />
          {docsHref && <DocsLink href={docsHref} variant="header" className="hidden sm:flex" />}
          <SearchTrigger />
          <QuickCreateMenu />
        </div>
      </header>
    </>
  )
}
