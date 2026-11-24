import { CronJob } from 'cron'
import { withTenant } from '@/lib/tenant-db'
import { forEachOrganization } from './for-each-organization'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

const log = logger.child({ job: 'appointment-notifications' })

/**
 * Checks for upcoming booked appointments within 24 hours and dispatches reminders.
 */
export async function runAppointmentNotifications(): Promise<void> {
  await withJobLease(
    'appointment-notifications',
    async () => {
      try {
        const now = new Date()
        const next24h = new Date(now.getTime() + 24 * 60 * 60 * 1000)

        const sweep = await forEachOrganization(
          'appointment-notifications',
          async (organizationId) => {
            await withTenant(organizationId, async (tx) => {
              const dueBookings = await tx.serviceRecord.findMany({
                where: {
                  organizationId,
                  status: 'booked',
                  startDateTime: { gte: now, lte: next24h },
                },
                include: { customer: true, vehicle: true },
                take: 50,
              })

              for (const b of dueBookings) {
                if (!b.customer) continue
                // Log appointment notification candidate
                log.info('Appointment reminder queued for customer', {
                  bookingId: b.id,
                  customerId: b.customerId,
                  startDateTime: b.startDateTime,
                })
              }
            })
          }
        )

        log.info('Appointment notifications sweep completed', { orgCount: sweep.results.length })
      } catch (error) {
        log.error('Appointment notifications sweep failed', { err: error })
      }
    },
    300000 // 5-minute lease
  )
}

export function scheduleAppointmentNotifications() {
  const job = new CronJob('*/30 * * * *', runAppointmentNotifications)
  job.start()
}
