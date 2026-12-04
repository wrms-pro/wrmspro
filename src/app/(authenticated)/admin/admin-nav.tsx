'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { isNavItemActive } from '@/lib/sidebar-active'
import { BookOpen, Building2, Settings, ShieldCheck, Users } from 'lucide-react'

const adminNav = [
  {
    titleKey: 'nav.overview.title',
    descriptionKey: 'nav.overview.description',
    href: '/admin',
    icon: ShieldCheck,
  },
  {
    titleKey: 'nav.users.title',
    descriptionKey: 'nav.users.description',
    href: '/admin/users',
    icon: Users,
  },
  {
    titleKey: 'nav.organizations.title',
    descriptionKey: 'nav.organizations.description',
    href: '/admin/organizations',
    icon: Building2,
  },
  {
    titleKey: 'nav.blog.title',
    descriptionKey: 'nav.blog.description',
    href: '/admin/blog',
    icon: BookOpen,
  },
  {
    titleKey: 'nav.settings.title',
    descriptionKey: 'nav.settings.description',
    href: '/admin/settings',
    icon: Settings,
  },
]

export function AdminNav({ isSuperAdmin = false }: { isSuperAdmin?: boolean }) {
  const pathname = usePathname()
  const t = useTranslations('admin')

  const items = isSuperAdmin
    ? adminNav
    : adminNav.filter((item) => item.href === '/admin' || item.href === '/admin/users')
  const allAdminHrefs = items.map((item) => item.href)

  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const isActive = isNavItemActive(pathname, item.href, allAdminHrefs)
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
              <p className={cn('truncate', isActive && 'font-medium')}>{t(item.titleKey)}</p>
              <p className="hidden truncate text-xs text-muted-foreground lg:block">
                {t(item.descriptionKey)}
              </p>
            </div>
          </Link>
        )
      })}
    </nav>
  )
}
