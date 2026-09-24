import { AppCard } from '@/components/app-card'
import { docsUrl, releaseNotesUrl, siteUrl } from '@/lib/external-links'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { Separator } from '@/components/ui/separator'
import { ExternalLink, Info } from 'lucide-react'

export default async function AboutSettingsPage() {
  const t = await getTranslations('settings')
  const version = process.env.APP_VERSION || 'development'
  // Unpublished destinations (docs, changelog) are left out rather than
  // listed as links to a 404.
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
    </div>
  )
}
