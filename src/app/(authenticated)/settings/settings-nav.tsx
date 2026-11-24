'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import type { PlanFeatures } from '@/lib/features'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Banknote,
  Building2,
  CalendarClock,
  Car,
  Clock,
  CreditCard,
  Database,
  Disc3,
  Download,
  FileText,
  Gauge,
  Globe,
  Info,
  Key,
  ListChecks,
  Mail,
  Plug,
  Layout,
  MessagesSquare,
  Percent,
  Tags,
  UserCog,
  UsersRound,
  ShieldCheck,
  Webhook,
  Wrench,
  BellRing,
  LifeBuoy,
  FileSpreadsheet,
  Keyboard,
  Share2,
} from 'lucide-react'

type SettingsNavItem = {
  key: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  gate?: keyof PlanFeatures
  cloudOnly?: boolean
  selfHostedOnly?: boolean
  /**
   * Hidden unless the platform has switched support requests on. Implies cloud
   * already, since the flag is only ever true in cloud mode.
   */
  supportOnly?: boolean
  /** Other pages this entry stands for, so it stays highlighted on them. */
  alsoActiveFor?: string[]
}

type SettingsCategory = {
  key: string
  items: SettingsNavItem[]
}

function isItemActive(item: SettingsNavItem, pathname: string): boolean {
  return pathname === item.href || (item.alsoActiveFor?.includes(pathname) ?? false)
}

const settingsCategories: SettingsCategory[] = [
  {
    key: 'general',
    items: [
      { key: 'company', href: '/settings/company', icon: Building2 },
      { key: 'subscription', href: '/settings/subscription', icon: CreditCard, cloudOnly: true },
      { key: 'account', href: '/settings/account', icon: UserCog },
      { key: 'team', href: '/settings/team', icon: UsersRound },
      { key: 'roles', href: '/settings/roles', icon: ShieldCheck },
      { key: 'shortcuts', href: '/settings/shortcuts', icon: Keyboard },
      { key: 'localization', href: '/settings/localization', icon: Globe },
      { key: 'support', href: '/settings/support', icon: LifeBuoy, supportOnly: true },
    ],
  },
  {
    key: 'billing',
    items: [
      { key: 'invoice', href: '/settings/invoice', icon: FileText },
      { key: 'templates', href: '/settings/templates', icon: Layout, gate: 'customTemplates' },
      { key: 'payment', href: '/settings/payment', icon: Banknote, gate: 'payments' },
      { key: 'tax', href: '/settings/tax', icon: Percent },
      { key: 'priceLists', href: '/settings/price-lists', icon: Tags },
    ],
  },
  {
    key: 'communications',
    items: [
      { key: 'providers', href: '/settings/providers', icon: MessagesSquare },
      { key: 'emailTemplates', href: '/settings/email-templates', icon: Mail },
      { key: 'shareLinks', href: '/settings/share-links', icon: Share2 },
      {
        key: 'customerPortal',
        href: '/settings/customer-portal',
        icon: Globe,
        gate: 'customerPortal',
      },
    ],
  },
  {
    key: 'workshop',
    items: [
      { key: 'workshop', href: '/settings/workshop', icon: Wrench },
      { key: 'workOrderStatuses', href: '/settings/work-order-statuses', icon: ListChecks },
      { key: 'openingHours', href: '/settings/opening-hours', icon: Clock },
      { key: 'warranty', href: '/settings/warranty', icon: ShieldCheck },
      { key: 'conditionMarks', href: '/settings/condition-marks', icon: Car },
      { key: 'maintenance', href: '/settings/maintenance', icon: Gauge },
      { key: 'inspectionReminders', href: '/settings/inspection-reminders', icon: CalendarClock },
      { key: 'alerts', href: '/settings/alerts', icon: BellRing },
      { key: 'tireHotel', href: '/settings/tire-hotel', icon: Disc3, gate: 'tireHotel' },
      {
        key: 'reportSchedule',
        href: '/settings/report-schedule',
        icon: CalendarClock,
        gate: 'reports',
      },
    ],
  },
  {
    key: 'integrations',
    items: [
      // AI providers are apps like the rest: set up from their cards here,
      // which open /settings/ai.
      {
        key: 'integrations',
        href: '/settings/integrations',
        icon: Plug,
        alsoActiveFor: ['/settings/ai'],
      },
      { key: 'webhooks', href: '/settings/webhooks', icon: Webhook, gate: 'api' },
    ],
  },
  {
    key: 'system',
    items: [
      {
        key: 'data',
        href: '/settings/data',
        icon: Database,
        alsoActiveFor: ['/settings/data/import'],
      },
      { key: 'dataImport', href: '/settings/data/import', icon: FileSpreadsheet },
      { key: 'install', href: '/settings/install', icon: Download },
      // Self-hosted: enter and validate a key. Cloud: white-label comes with
      // the plan, so the page only reports whether it is on.
      { key: 'license', href: '/settings/license', icon: Key },
      { key: 'about', href: '/settings/about', icon: Info },
    ],
  },
]

export function SettingsNav({
  features,
  isCloud,
  supportEnabled,
  mobile,
}: {
  features?: PlanFeatures
  isCloud?: boolean
  supportEnabled?: boolean
  mobile?: boolean
}) {
  const pathname = usePathname()
  const router = useRouter()
  const t = useTranslations('settings')

  const filterItem = (item: SettingsNavItem) => {
    if (item.cloudOnly && !isCloud) return false
    if (item.selfHostedOnly && isCloud) return false
    if (item.supportOnly && !supportEnabled) return false
    return true
  }

  if (mobile) {
    const allItems = settingsCategories.flatMap((c) => c.items.filter(filterItem))
    const activeItem = allItems.find((item) => isItemActive(item, pathname))

    return (
      <Select value={activeItem?.href ?? pathname} onValueChange={(value) => router.push(value)}>
        <SelectTrigger aria-label={t('title')} className="w-full">
          <SelectValue placeholder={t('title')} />
        </SelectTrigger>
        <SelectContent>
          {settingsCategories.map((category) => {
            const visibleItems = category.items.filter(filterItem)
            if (visibleItems.length === 0) return null
            return visibleItems.map((item) => (
              <SelectItem key={item.href} value={item.href}>
                {t(`nav.items.${item.key}.title`)}
              </SelectItem>
            ))
          })}
        </SelectContent>
      </Select>
    )
  }

  return (
    <nav className="flex flex-col gap-4">
      {settingsCategories.map((category) => {
        const visibleItems = category.items.filter(filterItem)
        if (visibleItems.length === 0) return null
        return (
          <div key={category.key}>
            <p className="mb-1 px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t(`nav.categories.${category.key}`)}
            </p>
            <div className="flex flex-col gap-0.5">
              {visibleItems.map((item) => {
                const isActive = isItemActive(item, pathname)
                const isLocked = !!(item.gate && features && !features[item.gate])
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
                      isActive
                        ? 'bg-brand/10 text-brand-text font-medium'
                        : isLocked
                          ? 'text-muted-foreground/50 hover:bg-muted/50 hover:text-muted-foreground'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className={cn('truncate', isActive && 'font-medium')}>
                          {t(`nav.items.${item.key}.title`)}
                        </p>
                        {isLocked && (
                          <span className="shrink-0 rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                            {t('nav.pro')}
                          </span>
                        )}
                      </div>
                      <p className="hidden truncate text-xs text-muted-foreground lg:block">
                        {t(`nav.items.${item.key}.description`)}
                      </p>
                    </div>
                  </Link>
                )
              })}
            </div>
          </div>
        )
      })}
    </nav>
  )
}
