'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Gift, Loader2 } from 'lucide-react'
import { AppCard } from '@/components/app-card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  grantablePlans,
  grantDurations,
  type GrantablePlan,
  type GrantDuration,
} from '../Schema/adminSchema'
import {
  grantOrganizationAccess,
  revokeOrganizationAccess,
} from '../Actions/grantOrganizationAccess'

export function GrantAccessCard({
  organizationId,
  hasActiveSubscription,
  managedByStripe,
}: {
  organizationId: string
  hasActiveSubscription: boolean
  managedByStripe: boolean
}) {
  const t = useTranslations('admin.grantAccess')
  const router = useRouter()
  const [plan, setPlan] = useState<GrantablePlan>('large')
  const [duration, setDuration] = useState<GrantDuration>('forever')
  const [pending, setPending] = useState<'grant' | 'revoke' | null>(null)

  const handleGrant = async () => {
    setPending('grant')
    const result = await grantOrganizationAccess({ organizationId, plan, duration })
    setPending(null)
    if (result.success) {
      toast.success(t('granted'))
      router.refresh()
    } else {
      toast.error(result.error || t('grantFailed'))
    }
  }

  const handleRevoke = async () => {
    if (!window.confirm(t('revokeConfirm'))) return
    setPending('revoke')
    const result = await revokeOrganizationAccess({ organizationId })
    setPending(null)
    if (result.success) {
      toast.success(t('revoked'))
      router.refresh()
    } else {
      toast.error(result.error || t('revokeFailed'))
    }
  }

  return (
    <AppCard icon={Gift} title={t('title')} description={t('description')}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="grantPlan">{t('plan')}</Label>
            <Select value={plan} onValueChange={(v) => setPlan(v as GrantablePlan)}>
              <SelectTrigger id="grantPlan">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {grantablePlans.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`plans.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="grantDuration">{t('duration')}</Label>
            <Select value={duration} onValueChange={(v) => setDuration(v as GrantDuration)}>
              <SelectTrigger id="grantDuration">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {grantDurations.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`durations.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {managedByStripe && (
          <p className="text-xs text-muted-foreground">{t('stripeNote')}</p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button onClick={handleGrant} disabled={pending !== null}>
            {pending === 'grant' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('grant')}
          </Button>
          {hasActiveSubscription && !managedByStripe && (
            <Button variant="outline" onClick={handleRevoke} disabled={pending !== null}>
              {pending === 'revoke' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('revoke')}
            </Button>
          )}
        </div>
      </div>
    </AppCard>
  )
}
