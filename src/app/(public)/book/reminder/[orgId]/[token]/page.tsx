import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { freeSlots } from '@/features/vehicles/Lib/reminderBooking'
import {
  busyTimes,
  eligibleTechnicians,
  findBookableReminder,
  loadReminderBookingSettings,
} from '@/features/vehicles/Lib/reminderBookingData'
import { ReminderBookingPicker } from './reminder-booking-picker'

// A personal link: never indexed, never cached.
export const metadata: Metadata = { robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

/**
 * The page an inspection reminder email links to: pick a time, and the job is
 * booked. The token in the URL is the only authorisation; see
 * bookReminderSlot, which re-checks everything this page shows.
 */
export default async function ReminderBookingPage({
  params,
}: {
  params: Promise<{ orgId: string; token: string }>
}) {
  const { orgId, token } = await params
  const org = await db.organization.findUnique({ where: { id: orgId }, select: { name: true } })
  if (!org) notFound()

  const now = new Date()
  const view = await withTenant(orgId, async (tx) => {
    const settings = await loadReminderBookingSettings(tx, orgId)
    const reminder = await findBookableReminder(tx, orgId, token, now)
    if (!reminder || !settings.enabled || !settings.directBooking)
      return { settings, reminder: null, slots: [] }
    const technicians = await eligibleTechnicians(tx, orgId, settings)
    const ids = technicians.map((t) => t.id)
    const busy = await busyTimes(
      tx,
      orgId,
      ids,
      now,
      new Date(now.getTime() + (settings.windowDays + 2) * 86_400_000)
    )
    return { settings, reminder, slots: freeSlots({ settings, technicianIds: ids, busy, now }) }
  })

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">{org.name}</h1>
          <p className="mt-2 text-muted-foreground">Book your inspection</p>
        </div>
        {view.reminder ? (
          <ReminderBookingPicker
            organizationId={orgId}
            token={token}
            timeZone={view.settings.timeZone}
            title={view.reminder.title}
            vehicle={
              view.reminder.vehicle
                ? `${view.reminder.vehicle.year} ${view.reminder.vehicle.make} ${view.reminder.vehicle.model}${
                    view.reminder.vehicle.licensePlate
                      ? ` (${view.reminder.vehicle.licensePlate})`
                      : ''
                  }`
                : ''
            }
            slots={view.slots.map((s) => ({
              start: s.start.toISOString(),
              end: s.end.toISOString(),
            }))}
            fallbackPhone={view.settings.fallbackPhone}
          />
        ) : (
          <div className="rounded-lg border bg-card p-6 text-center shadow-sm">
            <p className="font-medium">This booking link has expired or has already been used.</p>
            {view.settings.fallbackPhone && (
              <p className="mt-2 text-sm text-muted-foreground">
                Call us on{' '}
                <a
                  className="font-medium text-brand-text"
                  href={`tel:${view.settings.fallbackPhone}`}
                >
                  {view.settings.fallbackPhone}
                </a>{' '}
                to book.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
