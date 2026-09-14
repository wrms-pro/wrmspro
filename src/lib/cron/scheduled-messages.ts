import { CronJob } from 'cron'
import { withTenant } from '@/lib/tenant-db'
import { forEachOrganization } from './for-each-organization'
import {
  dispatchScheduledMessage,
  nextSendAt,
} from '@/features/scheduled-messages/Lib/dispatchScheduledMessage'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'scheduled-messages' })

/** Nothing older than this is sent on a late start; it is marked failed instead. */
const MAX_LATENESS_MS = 24 * 60 * 60 * 1000

/**
 * Send everything whose time has come.
 *
 * Each message is isolated: one broken address must not hold up the rest of
 * the queue. A repeating message rolls forward to its next slot whether the
 * send worked or not, so a single failure doesn't stop the series.
 */
export async function processDueMessages(now = new Date()): Promise<number> {
  // One workshop at a time. ADR-014 class 3, resolved by iterating rather than
  // by an exempt connection -- see `for-each-organization.ts` for the reasoning
  // and for what iterating buys beyond the tenancy: a workshop whose message
  // throws no longer ends the tick for everyone after it in the queue.
  const sweep = await forEachOrganization('scheduled-messages', (organizationId) =>
    processDueForOrganization(organizationId, now)
  )
  return sweep.results.reduce((total, sent) => total + sent, 0)
}

async function processDueForOrganization(organizationId: string, now: Date): Promise<number> {
  // `take` is per workshop now rather than across all of them, which is the
  // fairer reading: a workshop with a large backlog no longer starves every
  // other workshop's messages out of the same tick.
  const due = await withTenant(organizationId, (tx) =>
    tx.scheduledMessage.findMany({
      where: { organizationId, status: 'scheduled', sendAt: { lte: now } },
      select: {
        id: true,
        channel: true,
        subject: true,
        body: true,
        recipient: true,
        organizationId: true,
        customerId: true,
        vehicleId: true,
        sendAt: true,
        frequency: true,
        endDate: true,
        runCount: true,
      },
      orderBy: { sendAt: 'asc' },
      take: 200,
    })
  )

  let sent = 0

  for (const message of due) {
    const isStale = now.getTime() - message.sendAt.getTime() > MAX_LATENESS_MS
    const following = nextSendAt(message.sendAt, message.frequency, message.endDate, now)

    if (isStale) {
      // A day late is no longer the message the workshop meant to send, so it
      // is recorded as missed rather than delivered out of context.
      await withTenant(organizationId, (tx) =>
        tx.scheduledMessage.update({
          where: { id: message.id },
          data: {
            status: following ? 'scheduled' : 'failed',
            sendAt: following ?? message.sendAt,
            lastRunAt: now,
            errorMessage: 'Missed its send window and was skipped',
          },
        })
      )
      log.warn('Skipped stale scheduled message', { messageId: message.id })
      continue
    }

    try {
      await dispatchScheduledMessage(message)
      await withTenant(organizationId, (tx) =>
        tx.scheduledMessage.update({
          where: { id: message.id },
          data: {
            status: following ? 'scheduled' : 'sent',
            sendAt: following ?? message.sendAt,
            sentAt: now,
            lastRunAt: now,
            runCount: message.runCount + 1,
            errorMessage: null,
          },
        })
      )
      sent++
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      await withTenant(organizationId, (tx) =>
        tx.scheduledMessage.update({
          where: { id: message.id },
          data: {
            status: following ? 'scheduled' : 'failed',
            sendAt: following ?? message.sendAt,
            lastRunAt: now,
            runCount: message.runCount + 1,
            errorMessage,
          },
        })
      )
      log.error('Scheduled message send failed', { messageId: message.id, reason: errorMessage })
    }
  }

  return sent
}

/** One tick of the job, callable by the timer below or over HTTP (see cron/jobs.ts). */
export async function runScheduledMessages(): Promise<void> {
  await withJobLease('scheduled-messages', async () => {
    try {
      const sent = await processDueMessages()
      if (sent > 0) {
        log.info('Scheduled messages sent', { sent })
      }
    } catch (error) {
      log.error('Scheduled-message sweep failed', { err: error })
    }
  })
}

/** Minute-by-minute scan, so a message goes out on the minute it was set for. */
export function processScheduledMessages() {
  const job = new CronJob('* * * * *', runScheduledMessages)
  job.start()
  log.info('Scheduled-message processor started', { schedule: 'every minute' })
}
