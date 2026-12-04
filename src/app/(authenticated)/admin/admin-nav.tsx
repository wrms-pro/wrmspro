'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { isNavItemActive } from '@/lib/sidebar-active'
import { BookOpen, Building2, Settings, ShieldCheck, Sparkles, Users } from 'lucide-react'

const adminNav = [
  {
    titleKey: 'nav.overview.title',
    descriptionKey: 'nav.overview.description',
    href: '/admin',
    icon: ShieldCheck,
    audience: 'admin' as const,
  },
  {
    titleKey: 'nav.users.title',
    descriptionKey: 'nav.users.description',
    href: '/admin/users',
    icon: Users,
    audience: 'admin' as const,
  },
  {
    titleKey: 'nav.organizations.title',
    descriptionKey: 'nav.organizations.description',
    href: '/admin/organizations',
    icon: Building2,
    audience: 'super' as const,
  },
  {
    titleKey: 'nav.blog.title',
    descriptionKey: 'nav.blog.description',
    href: '/admin/blog',
    icon: BookOpen,
    audience: 'blog_content' as const,
  },
  {
    label: 'AI Blog Automation',
    description: 'API key, preview & daily scheduler',
    href: '/admin/blog/automation',
    icon: Sparkles,
    audience: 'blog_automation' as const,
  },
  {
    titleKey: 'nav.settings.title',
    descriptionKey: 'nav.settings.description',
    href: '/admin/settings',
    icon: Settings,
    audience: 'super' as const,
  },
]

export function AdminNav({
  isSuperAdmin = false,
  isBlogAutomationAdmin = false,
  isBlogger = false,
}: {
  isSuperAdmin?: boolean
  isBlogAutomationAdmin?: boolean
  isBlogger?: boolean
}) {
  const pathname = usePathname()
  const t = useTranslations('admin')

  const allowAutomation = isSuperAdmin || isBlogAutomationAdmin

  const items = adminNav.filter((item) => {
    if (isBlogger && !allowAutomation) {
      return item.audience === 'blog_content'
    }
    if (item.audience === 'super') return isSuperAdmin
    if (item.audience === 'blog_automation') return allowAutomation
    if (item.audience === 'blog_content') return allowAutomation || isBlogger
    return isSuperAdmin || allowAutomation
  })

  const allAdminHrefs = items.map((item) => item.href)

  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const isActive = isNavItemActive(pathname, item.href, allAdminHrefs)
        const title = 'label' in item && item.label ? item.label : t(item.titleKey!)
        const description =
          'description' in item && item.description ? item.description : t(item.descriptionKey!)

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
              isActive
                ? 'bg-brand/10 text-brand-text font-medium'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <p className={cn('truncate', isActive && 'font-medium')}>{title}</p>
              <p className="hidden truncate text-xs text-muted-foreground lg:block">
                {description}
              </p>
            </div>
          </Link>
        )
      })}
    </nav>
  )
}
