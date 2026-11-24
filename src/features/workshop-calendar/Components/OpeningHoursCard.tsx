'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Clock, Copy, Loader2 } from 'lucide-react'
import { AppCard } from '@/components/app-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { saveOpeningHours } from '../Actions/openingHoursActions'
import { type WeekHours, minutesOf } from '../Lib/calendar'
import { weekdayName } from '../Lib/format'

/** Monday first, Sunday last, as a standard working week reads. */
const ORDER = [1, 2, 3, 4, 5, 6, 0]

export function OpeningHoursCard({ week, canEdit }: { week: WeekHours; canEdit: boolean }) {
  const t = useTranslations('workshopCalendar.hours')
  const locale = useLocale()
  const router = useRouter()
  const [days, setDays] = useState<WeekHours>(week)
  const [saving, setSaving] = useState(false)

  const set = (weekday: number, patch: Partial<WeekHours[number]>) =>
    setDays((prev) => prev.map((d, i) => (i === weekday ? { ...d, ...patch } : d)))

  const invalid = ORDER.filter(
    (weekday) =>
      days[weekday].open && minutesOf(days[weekday].start) >= minutesOf(days[weekday].end)
  )

  const handleSave = async () => {
    if (invalid.length > 0) {
      toast.error(t('invalid', { day: weekdayName(invalid[0], locale) }))
      return
    }
    setSaving(true)
    try {
      const res = await saveOpeningHours(days)
      if (!res.success)
        throw new Error(
          res.error || t('failed', { defaultMessage: 'Could not save opening hours' })
        )
      toast.success(t('saved', { defaultMessage: 'Opening hours saved' }))
      router.refresh()
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('failed', { defaultMessage: 'Could not save opening hours' })
      )
    } finally {
      setSaving(false)
    }
  }

  const copyMonday = () => {
    const monday = days[1]
    setDays((prev) =>
      prev.map((d, i) =>
        i >= 2 && i <= 5 ? { ...d, open: monday.open, start: monday.start, end: monday.end } : d
      )
    )
    toast.success(t('copied', { defaultMessage: 'Copied Monday hours to Tuesday–Friday' }))
  }

  return (
    <AppCard
      title={t('title', { defaultMessage: 'Opening hours' })}
      description={t('description', {
        defaultMessage:
          'When the workshop is open on each day of the week. Online booking and workboard lane shading follow this.',
      })}
      action={
        canEdit ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={copyMonday} disabled={saving}>
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              {t('copyMonday', { defaultMessage: 'Copy Monday' })}
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving || invalid.length > 0}>
              {saving ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Clock className="mr-1.5 h-3.5 w-3.5" />
              )}
              {t('save', { defaultMessage: 'Save hours' })}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="divide-y divide-border/60">
        {ORDER.map((weekday) => {
          const day = days[weekday]
          const isInvalid = day.open && minutesOf(day.start) >= minutesOf(day.end)

          return (
            <div
              key={weekday}
              className="flex flex-col sm:flex-row sm:items-center justify-between py-2.5 gap-2"
            >
              <div className="flex items-center gap-3 w-40">
                <Switch
                  id={`open-${weekday}`}
                  checked={day.open}
                  disabled={!canEdit || saving}
                  onCheckedChange={(open) => set(weekday, { open })}
                />
                <label
                  htmlFor={`open-${weekday}`}
                  className={`text-sm font-medium cursor-pointer ${
                    day.open ? 'text-foreground' : 'text-muted-foreground'
                  }`}
                >
                  {weekdayName(weekday, locale)}
                </label>
              </div>

              {day.open ? (
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      {t('opens', { defaultMessage: 'Opens' })}
                    </span>
                    <Input
                      type="time"
                      aria-label={`${weekdayName(weekday, locale)} opening time`}
                      value={day.start}
                      disabled={!canEdit || saving}
                      onChange={(e) => set(weekday, { start: e.target.value })}
                      className="h-8 w-28 text-xs font-mono"
                    />
                  </div>
                  <span className="text-muted-foreground text-xs">–</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      {t('closes', { defaultMessage: 'Closes' })}
                    </span>
                    <Input
                      type="time"
                      aria-label={`${weekdayName(weekday, locale)} closing time`}
                      value={day.end}
                      disabled={!canEdit || saving}
                      onChange={(e) => set(weekday, { end: e.target.value })}
                      className={`h-8 w-28 text-xs font-mono ${isInvalid ? 'border-destructive text-destructive' : ''}`}
                    />
                  </div>
                </div>
              ) : (
                <span className="text-xs text-muted-foreground italic sm:pr-8">
                  {t('closed', { defaultMessage: 'Closed' })}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </AppCard>
  )
}
