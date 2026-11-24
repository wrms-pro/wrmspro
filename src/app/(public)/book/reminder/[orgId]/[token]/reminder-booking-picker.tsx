'use client'

import { useMemo, useState } from 'react'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { bookReminderSlot } from '@/features/vehicles/Actions/reminderBookingActions'
import { cn } from '@/lib/utils'

type Slot = { start: string; end: string }

function formatIn(timeZone: string, iso: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone }).format(new Date(iso))
}

/** Pick one of the free times the workshop's settings allow, then confirm. */
export function ReminderBookingPicker({
  organizationId,
  token,
  timeZone,
  title,
  vehicle,
  slots,
  fallbackPhone,
}: {
  organizationId: string
  token: string
  timeZone: string
  title: string
  vehicle: string
  slots: Slot[]
  fallbackPhone: string
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [booked, setBooked] = useState<Slot | null>(null)

  // Grouped by the workshop's calendar day, in the workshop's time zone.
  const days = useMemo(() => {
    const groups = new Map<string, Slot[]>()
    for (const slot of slots) {
      const day = formatIn(timeZone, slot.start, { weekday: 'long', day: 'numeric', month: 'long' })
      groups.set(day, [...(groups.get(day) ?? []), slot])
    }
    return [...groups]
  }, [slots, timeZone])

  async function confirm() {
    if (!selected) return
    setSaving(true)
    setError(null)
    try {
      const result = await bookReminderSlot({ organizationId, token, start: selected })
      if (!result.success) {
        setError(result.error)
        return
      }
      setBooked({ start: result.start, end: result.end })
    } finally {
      setSaving(false)
    }
  }

  if (booked) {
    return (
      <div className="rounded-lg border bg-card p-6 text-center shadow-sm" role="status">
        <CheckCircle2 className="mx-auto h-8 w-8 text-success" aria-hidden />
        <p className="mt-3 font-semibold">You're booked in</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {title} for your {vehicle},{' '}
          {formatIn(timeZone, booked.start, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            hour: 'numeric',
            minute: '2-digit',
          })}
          .
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4 rounded-lg border bg-card p-6 shadow-sm">
      <div>
        <p className="font-semibold">{title}</p>
        {vehicle && <p className="text-sm text-muted-foreground">{vehicle}</p>}
      </div>

      {slots.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          There are no free times online right now.
          {fallbackPhone && (
            <>
              {' '}
              Call us on{' '}
              <a className="font-medium text-brand-text" href={`tel:${fallbackPhone}`}>
                {fallbackPhone}
              </a>{' '}
              to book.
            </>
          )}
        </p>
      ) : (
        <>
          <div className="max-h-[28rem] space-y-4 overflow-y-auto pr-1">
            {days.map(([day, daySlots]) => (
              <section key={day} aria-label={day}>
                <h2 className="mb-2 text-sm font-medium">{day}</h2>
                <div className="flex flex-wrap gap-2">
                  {daySlots.map((slot) => (
                    <Button
                      key={slot.start}
                      type="button"
                      size="sm"
                      variant={selected === slot.start ? 'default' : 'outline'}
                      aria-pressed={selected === slot.start}
                      onClick={() => setSelected(slot.start)}
                      className={cn('tabular-nums')}
                    >
                      {formatIn(timeZone, slot.start, { hour: 'numeric', minute: '2-digit' })}
                    </Button>
                  ))}
                </div>
              </section>
            ))}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive-text">
              {error}
            </p>
          )}
          <Button type="button" className="w-full" onClick={confirm} disabled={!selected || saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Book this time
          </Button>
          {fallbackPhone && (
            <p className="text-center text-xs text-muted-foreground">
              Prefer to call?{' '}
              <a className="font-medium" href={`tel:${fallbackPhone}`}>
                {fallbackPhone}
              </a>
            </p>
          )}
        </>
      )}
    </div>
  )
}
