'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarClock, Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { AppCard } from '@/components/app-card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { setSettings } from '@/features/settings/Actions/settingsActions'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { parseReminderBookingSettings } from '@/features/vehicles/Lib/reminderBooking'
import { ReadOnlyBanner, ReadOnlyWrapper, SaveButton } from '../read-only-guard'

const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
]

/**
 * Settings -> Inspection reminders. When on, the hourly reminder job emails a
 * vehicle's customer ahead of each reminder's due date, with a link to book a
 * free time -- a real job on the work board -- or a number to call.
 */
export function InspectionRemindersSettings({
  settings,
  technicians,
}: {
  settings: Record<string, string>
  technicians: Array<{ id: string; name: string }>
}) {
  const router = useRouter()
  const initial = parseReminderBookingSettings(settings)
  const [enabled, setEnabled] = useState(initial.enabled)
  const [leadDays, setLeadDays] = useState(String(initial.leadDays))
  const [directBooking, setDirectBooking] = useState(initial.directBooking)
  const [duration, setDuration] = useState(String(initial.durationMinutes))
  const [notice, setNotice] = useState(String(initial.noticeHours))
  const [windowDays, setWindowDays] = useState(String(initial.windowDays))
  const [expiryDays, setExpiryDays] = useState(String(initial.expiryDays))
  const [days, setDays] = useState<number[]>(initial.days)
  const [open, setOpen] = useState(initial.open)
  const [close, setClose] = useState(initial.close)
  const [techIds, setTechIds] = useState<string[]>(initial.technicianIds)
  const [phone, setPhone] = useState(initial.fallbackPhone)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (directBooking && open >= close) {
      setError('Closing time must be after opening time.')
      return
    }
    if (directBooking && days.length === 0) {
      setError('Pick at least one day customers can book.')
      return
    }
    setError(null)
    setSaving(true)
    const result = await setSettings({
      [SETTING_KEYS.INSPECTION_REMINDERS_ENABLED]: String(enabled),
      [SETTING_KEYS.INSPECTION_REMINDERS_LEAD_DAYS]: leadDays,
      [SETTING_KEYS.INSPECTION_REMINDERS_DIRECT_BOOKING]: String(directBooking),
      [SETTING_KEYS.INSPECTION_REMINDERS_DURATION_MINUTES]: duration,
      [SETTING_KEYS.INSPECTION_REMINDERS_NOTICE_HOURS]: notice,
      [SETTING_KEYS.INSPECTION_REMINDERS_WINDOW_DAYS]: windowDays,
      [SETTING_KEYS.INSPECTION_REMINDERS_EXPIRY_DAYS]: expiryDays,
      [SETTING_KEYS.INSPECTION_REMINDERS_DAYS]: days.join(','),
      [SETTING_KEYS.INSPECTION_REMINDERS_OPEN]: open,
      [SETTING_KEYS.INSPECTION_REMINDERS_CLOSE]: close,
      [SETTING_KEYS.INSPECTION_REMINDERS_TECHNICIANS]: techIds.join(','),
      [SETTING_KEYS.INSPECTION_REMINDERS_FALLBACK_PHONE]: phone.trim(),
    })
    setSaving(false)
    if (!result.success) {
      setError(result.error ?? 'The settings could not be saved.')
      return
    }
    toast.success('Inspection reminder settings saved')
    router.refresh()
  }

  const numberField = (
    id: string,
    label: string,
    hint: string,
    value: string,
    set: (v: string) => void,
    min: number,
    max: number
  ) => (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1">
        <Label htmlFor={id}>{label}</Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => set(e.target.value)}
        className="w-24 text-right"
      />
    </div>
  )

  return (
    <div className="space-y-6">
      <ReadOnlyBanner />
      <AppCard icon={CalendarClock} title="Inspection reminders" contentClassName="space-y-6">
        <p className="text-sm text-muted-foreground">
          Email customers before a vehicle reminder comes due, with a link to book a time. Bookings
          appear on the work board as scheduled jobs.
        </p>

        <ReadOnlyWrapper>
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor="ir-enabled">Email customers</Label>
                <p className="text-xs text-muted-foreground">
                  For reminders on a vehicle whose customer has an email address.
                </p>
              </div>
              <Switch id="ir-enabled" checked={enabled} onCheckedChange={setEnabled} />
            </div>

            {numberField(
              'ir-lead',
              'Lead time (days)',
              'How long before the due date the email is sent.',
              leadDays,
              setLeadDays,
              0,
              90
            )}

            <Separator />

            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor="ir-direct">Direct booking</Label>
                <p className="text-xs text-muted-foreground">
                  Include a link to pick a free time. Off: the email asks them to call.
                </p>
              </div>
              <Switch id="ir-direct" checked={directBooking} onCheckedChange={setDirectBooking} />
            </div>

            {directBooking && (
              <>
                {numberField(
                  'ir-duration',
                  'Booking length (minutes)',
                  'How long each booked inspection takes.',
                  duration,
                  setDuration,
                  15,
                  480
                )}
                {numberField(
                  'ir-notice',
                  'Minimum notice (hours)',
                  'The earliest a slot can start from now.',
                  notice,
                  setNotice,
                  0,
                  336
                )}
                {numberField(
                  'ir-window',
                  'Booking window (days)',
                  'How far ahead customers can book.',
                  windowDays,
                  setWindowDays,
                  1,
                  90
                )}
                {numberField(
                  'ir-expiry',
                  'Link expiry (days)',
                  'How long the booking link keeps working.',
                  expiryDays,
                  setExpiryDays,
                  1,
                  180
                )}

                <div className="space-y-2">
                  <Label>Opening days</Label>
                  <div className="flex flex-wrap gap-3">
                    {WEEKDAYS.map(({ day, label }) => (
                      <label key={day} className="flex items-center gap-1.5 text-sm">
                        <Checkbox
                          checked={days.includes(day)}
                          onCheckedChange={(checked) =>
                            setDays((current) =>
                              checked ? [...current, day] : current.filter((d) => d !== day)
                            )
                          }
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="ir-open">Opens</Label>
                    <Input
                      id="ir-open"
                      type="time"
                      value={open}
                      onChange={(e) => setOpen(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ir-close">Closes</Label>
                    <Input
                      id="ir-close"
                      type="time"
                      value={close}
                      onChange={(e) => setClose(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Technicians who take bookings</Label>
                  <p className="text-xs text-muted-foreground">
                    None ticked means any active technician.
                  </p>
                  {technicians.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Add technicians on the Work Board first.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      {technicians.map((t) => (
                        <label key={t.id} className="flex items-center gap-1.5 text-sm">
                          <Checkbox
                            checked={techIds.includes(t.id)}
                            onCheckedChange={(checked) =>
                              setTechIds((current) =>
                                checked ? [...current, t.id] : current.filter((id) => id !== t.id)
                              )
                            }
                          />
                          {t.name}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor="ir-phone">Fallback phone</Label>
                <p className="text-xs text-muted-foreground">
                  Shown when no online time suits. Empty uses the workshop phone.
                </p>
              </div>
              <Input
                id="ir-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-48"
              />
            </div>

            {error && (
              <p role="alert" className="text-xs text-destructive-text">
                {error}
              </p>
            )}
          </div>
        </ReadOnlyWrapper>

        <SaveButton>
          <Separator />
          <Button onClick={save} disabled={saving}>
            {saving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save
          </Button>
        </SaveButton>
      </AppCard>
    </div>
  )
}
