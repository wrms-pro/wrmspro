'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Key } from 'lucide-react'
import { AppCard } from '@/components/app-card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'

/**
 * Settings -> License on the cloud.
 *
 * A key only means something to a self-hosted install. On the cloud,
 * white-label comes with every paid plan (PLAN_FEATURES), so this reports
 * whether it is on rather than asking for a key there is nothing to check
 * against.
 */
export function LicenseStatusCloud({
  whiteLabel,
  planName,
}: {
  whiteLabel: boolean
  planName: string | null
}) {
  const t = useTranslations('settings')

  return (
    <div className="space-y-6">
      <AppCard
        icon={Key}
        title={t('license.title')}
        description={t('license.cloudDescription')}
        contentClassName="space-y-4"
      >
        <div className="flex items-center gap-2">
          <Label>{t('license.status')}</Label>
          {whiteLabel ? (
            <Badge variant="default">{t('license.active')}</Badge>
          ) : (
            <Badge variant="secondary">{t('license.inactive')}</Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {whiteLabel
            ? t('license.includedInPlan', { plan: planName ?? '' })
            : t('license.notIncluded')}
        </p>
        {!whiteLabel && (
          <Button asChild size="sm">
            <Link href="/settings/subscription">{t('license.viewPlans')}</Link>
          </Button>
        )}
      </AppCard>
    </div>
  )
}
