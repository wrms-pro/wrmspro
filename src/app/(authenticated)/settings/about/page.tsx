import { AppCard } from '@/components/app-card'
import { docsUrl, releaseNotesUrl, siteUrl } from '@/lib/external-links'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { Separator } from '@/components/ui/separator'
import { Button } from '@/components/ui/button'
import { BookOpen, ExternalLink, Info } from 'lucide-react'

/**
 * Guides worth one click from Settings. The titles are the pages' own (the
 * documentation is written in English), and the paths are checked by the
 * docs link test, so a renamed page fails the build rather than a click.
 */
const POPULAR_GUIDES = [
  { title: 'Getting started', path: '/getting-started' },
  { title: 'Work orders', path: '/workshop/work-orders' },
  { title: 'Invoices and payments', path: '/billing/invoices' },
  { title: 'Customer portal', path: '/customer-experience/customer-portal' },
  { title: 'Roles and permissions', path: '/administration/roles-and-permissions' },
  { title: 'Troubleshooting', path: '/troubleshooting' },
] as const

export default async function AboutSettingsPage() {
  const t = await getTranslations('settings')
  // APP_VERSION when a release sets one; otherwise the build's commit, which
  // Amplify provides. "development" only on a local machine.
  const commit = process.env.AWS_COMMIT_ID?.slice(0, 7)
  const version = process.env.APP_VERSION || (commit ? `Build ${commit}` : 'development')
  // Unpublished destinations are left out rather than listed as links to a 404.
  const links = [
    { label: t('about.website'), href: siteUrl() },
    { label: t('about.documentation'), href: docsUrl() },
    { label: t('about.changelog'), href: releaseNotesUrl() },
  ].filter((link): link is { label: string; href: string } => link.href !== null)

  return (
    <div className="space-y-6">
      <AppCard
        icon={Info}
        title={t('about.title')}
        contentClassName="space-y-4"
      >
          <p className="text-sm text-muted-foreground">
            {t('about.description')}
          </p>
          <Separator />
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{t('about.version')}</span>
              <span className="text-sm font-medium">{version}</span>
            </div>
            {links.map((link) => (
              <div key={link.href} className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{link.label}</span>
                <Link
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm font-medium text-brand-text hover:underline"
                >
                  {link.label}
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            ))}
          </div>
        </AppCard>

      <AppCard icon={BookOpen} title={t('about.documentation')} contentClassName="space-y-4">
        <p className="text-sm text-muted-foreground">{t('about.docsDescription')}</p>
        <Button asChild>
          <a href={docsUrl() ?? '/docs'} target="_blank" rel="noopener noreferrer">
            <BookOpen className="mr-2 h-4 w-4" />
            {t('about.openDocs')}
          </a>
        </Button>
        <Separator />
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('about.popularGuides')}</p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {POPULAR_GUIDES.map((guide) => (
              <li key={guide.path}>
                <a
                  href={docsUrl(guide.path) ?? `/docs${guide.path}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-9 items-center gap-1 text-sm text-brand-text hover:underline"
                >
                  {guide.title}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </AppCard>
    </div>
  )
}
