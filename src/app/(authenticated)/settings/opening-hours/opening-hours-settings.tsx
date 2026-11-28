'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { AppCard } from '@/components/app-card'
import { Switch } from '@/components/ui/switch'
import { OpeningHoursCard } from '@/features/workshop-calendar/Components/OpeningHoursCard'
import { PublicHolidaysCard } from '@/features/workshop-calendar/Components/PublicHolidaysCard'
import {
  HolidayFeedsCard,
  type FeedItem,
} from '@/features/workshop-calendar/Components/HolidayFeedsCard'
import { ClosedDaysCard } from '@/features/workshop-calendar/Components/ClosedDaysCard'
import { TimeOffList } from '@/features/workshop-calendar/Components/TimeOffList'
import type { TechnicianOption } from '@/features/workshop-calendar/Components/TimeOffDialog'
import { setClosuresEnabled } from '@/features/workshop-calendar/Actions/openingHoursActions'
import type { ClosureView } from '@/features/workshop-calendar/Actions/closureActions'
import type { AbsenceView } from '@/features/workshop-calendar/Actions/absenceActions'
import type { WeekHours } from '@/features/workshop-calendar/Lib/calendar'
import type { HolidayCache, HolidayChoices } from '@/features/workshop-calendar/Lib/holidays'

interface Props {
  week: WeekHours
  initialClosures: ClosureView[]
  initialAbsences: AbsenceView[]
  technicians: TechnicianOption[]
  cache: HolidayCache | null
  holidayChoices: HolidayChoices
  holidayRegions: string[]
  initialFeeds?: FeedItem[]
  closuresEnabled: boolean
  canEdit: boolean
}

export function OpeningHoursSettings({
  week,
  initialClosures,
  initialAbsences,
  technicians,
  cache,
  holidayChoices,
  holidayRegions,
  initialFeeds = [],
  closuresEnabled,
  canEdit,
}: Props) {
  const t = useTranslations('workshopCalendar')
  const router = useRouter()
  const [enabled, setEnabled] = useState(closuresEnabled)
  const [toggling, setToggling] = useState(false)

  const handleToggle = async (val: boolean) => {
    setEnabled(val)
    setToggling(true)
    try {
      const res = await setClosuresEnabled(val)
      if (!res.success) throw new Error(res.error || 'Failed to update setting')
      toast.success(
        val ? 'Closures, holidays and leave enabled' : 'Closures, holidays and leave disabled'
      )
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not update setting')
      setEnabled(!val)
    } finally {
      setToggling(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Master Toggle Card */}
      <AppCard
        title={t('switch.title', { defaultMessage: 'Closed days and leave' })}
        description={t('switch.hint', {
          defaultMessage:
            'When enabled, public holidays, scheduled closures and technician leave directly affect workshop availability in booking and workboard lanes.',
        })}
      >
        <div className="flex items-center justify-between py-1">
          <label htmlFor="closures-master-switch" className="text-sm font-medium cursor-pointer">
            {t('switch.label', { defaultMessage: 'Use closed days, public holidays and leave' })}
          </label>
          <Switch
            id="closures-master-switch"
            checked={enabled}
            disabled={!canEdit || toggling}
            onCheckedChange={handleToggle}
          />
        </div>
      </AppCard>

      {/* Weekly Opening Hours */}
      <OpeningHoursCard week={week} canEdit={canEdit} />

      {/* When master toggle is on, show holidays, closures, and technician leave */}
      {enabled && (
        <>
          <PublicHolidaysCard
            cache={cache}
            initialChoices={holidayChoices}
            initialRegions={holidayRegions}
            canEdit={canEdit}
          />

          <HolidayFeedsCard initialFeeds={initialFeeds} canEdit={canEdit} />

          <ClosedDaysCard initialClosures={initialClosures} canEdit={canEdit} />

          <TimeOffList
            initialAbsences={initialAbsences}
            technicians={technicians}
            canEdit={canEdit}
          />
        </>
      )}
    </div>
  )
}
