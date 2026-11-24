'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Calendar, Loader2, RefreshCw } from 'lucide-react'
import { AppCard } from '@/components/app-card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AUSTRALIAN_REGIONS, type HolidayCache, type HolidayChoices } from '../Lib/holidays'
import {
  refreshPublicHolidays,
  saveHolidayChoices,
  saveHolidayRegions,
} from '../Actions/holidayActions'

interface Props {
  cache: HolidayCache | null
  initialChoices: HolidayChoices
  initialRegions: string[]
  canEdit: boolean
}

export function PublicHolidaysCard({ cache, initialChoices, initialRegions, canEdit }: Props) {
  const t = useTranslations('workshopCalendar.holidays')
  const router = useRouter()
  const [choices, setChoices] = useState<HolidayChoices>(initialChoices)
  const [region, setRegion] = useState<string>(initialRegions[0] || 'AU-NSW')
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState(false)

  const currentYear = new Date().getFullYear()
  const holidays = cache?.years[String(currentYear)] || []

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      const res = await refreshPublicHolidays()
      if (!res.success) throw new Error(res.error || 'Failed to refresh holidays')
      toast.success(t('refreshed', { defaultMessage: 'Public holidays refreshed from Nager.Date' }))
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not refresh public holidays')
    } finally {
      setRefreshing(false)
    }
  }

  const handleRegionChange = async (newRegion: string) => {
    setRegion(newRegion)
    setSaving(true)
    try {
      await saveHolidayRegions([newRegion])
      toast.success('Updated holiday state/territory')
      router.refresh()
    } catch {
      toast.error('Failed to update state/territory')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleHoliday = async (name: string, enabled: boolean) => {
    const updated = { ...choices, [name]: enabled }
    setChoices(updated)
    try {
      await saveHolidayChoices(updated)
      router.refresh()
    } catch {
      toast.error('Could not save holiday choice')
    }
  }

  return (
    <AppCard
      title={t('title', { defaultMessage: 'Australian Public Holidays' })}
      description={t('description', {
        defaultMessage:
          'Official Australian national and state public holidays. Days switched on are marked as closed in workshop availability.',
      })}
      action={
        canEdit ? (
          <div className="flex items-center gap-2">
            <Select
              value={region}
              onValueChange={handleRegionChange}
              disabled={saving || refreshing}
            >
              <SelectTrigger className="h-8 w-44 text-xs" aria-label="Select State/Territory">
                <SelectValue placeholder="Select State/Territory" />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(AUSTRALIAN_REGIONS).map(([code, name]) => (
                  <SelectItem key={code} value={code} className="text-xs">
                    {name} ({code.replace('AU-', '')})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing || saving}
            >
              {refreshing ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              )}
              {t('refresh', { defaultMessage: 'Refresh' })}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-2">
        {holidays.length === 0 ? (
          <div className="py-6 text-center text-xs text-muted-foreground">
            <Calendar className="mx-auto h-8 w-8 text-muted-foreground/50 mb-2" />
            <p>No public holidays loaded yet for {currentYear}.</p>
            {canEdit && (
              <Button size="sm" variant="outline" className="mt-2 text-xs" onClick={handleRefresh}>
                Load Australian Holidays
              </Button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {holidays.map((h) => {
              const isEnabled = choices[h.name] !== false
              const isStateSpecific = h.counties && h.counties.length > 0
              const dateObj = new Date(`${h.date}T00:00:00.000Z`)
              const formattedDate = new Intl.DateTimeFormat('en-AU', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              }).format(dateObj)

              return (
                <div
                  key={`${h.date}-${h.name}`}
                  className="flex items-center justify-between py-2 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <Switch
                      id={`hol-${h.date}-${h.name}`}
                      checked={isEnabled}
                      disabled={!canEdit}
                      onCheckedChange={(val) => handleToggleHoliday(h.name, val)}
                    />
                    <div>
                      <label
                        htmlFor={`hol-${h.date}-${h.name}`}
                        className="font-medium text-foreground text-sm cursor-pointer"
                      >
                        {h.localName || h.name}
                      </label>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-xs text-muted-foreground font-mono">
                          {formattedDate}
                        </span>
                        {isStateSpecific ? (
                          <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4">
                            {h.counties?.map((c) => c.replace('AU-', '')).join(', ')}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] px-1 py-0 h-4">
                            National
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </AppCard>
  )
}
