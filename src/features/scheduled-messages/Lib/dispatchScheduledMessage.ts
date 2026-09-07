import { withTenant } from '@/lib/tenant-db'
import { notify } from '@/lib/notify'
import { sendOrgMail, getOrgFromAddress } from '@/lib/email'
import { normalizeOrgPhone } from '@/lib/sms'
import { sendOnChannel } from '@/lib/notifications/channels'
import type { MessageFrequency } from '../Schema/scheduledMessageSchema'
import { nextRunSkippingMissed, repeats } from '@/lib/recurrence'

/** Everything a send needs, whether it comes from the cron or a manual push. */
export type DispatchableMessage = {
  id: string
  channel: string
  subject: string | null
  body: string
  recipient: string | null
  organizationId: string
  customerId: string | null
  vehicleId: string | null
}

/** Plain text to the minimal HTML the mail senders expect. */
function toHtml(body: string): string {
  const escaped = body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return `<div style="font-family:system-ui,sans-serif;white-space:pre-wrap;line-height:1.5;">${escaped}</div>`
}

/**
 * Send one scheduled message through its channel.
 *
 * Throws on anything that stops delivery, so the caller can record the reason
 * against the row. Outbound SMS and Telegram are logged to the same tables the
 * manual send paths write, which is what makes them show up in the customer's
 * conversation afterwards.
 */
export async function dispatchScheduledMessage(message: DispatchableMessage): Promise<void> {
  const { organizationId } = message

  // Each database operation below declares the tenant for itself, and none of
  // them wraps a send. The queued rows exist so a provider failure leaves a
  // trace, and one transaction around a branch would roll that row back on the
  // way out through its catch -- losing the record in exactly the case it was
  // written for.
  const customer = message.customerId
    ? await withTenant(organizationId, (tx) =>
        tx.customer.findFirst({
          where: { id: message.customerId as string, organizationId },
          select: { id: true, name: true, email: true, phone: true, telegramChatId: true },
        })
      )
    : null

  /**
   * Send and record on one channel, then throw if it did not go.
   *
   * `sendOnChannel` returns a failure rather than throwing, because the router
   * beside this one wants to fall through to the next channel. This caller
   * does not: the workshop chose the channel, and a scheduled message that
   * silently did not arrive is worse than one that visibly failed. The reason
   * is recorded against the scheduled row by whoever called us.
   */
  const send = async (channel: 'sms' | 'telegram' | 'whatsapp', to: string) => {
    const result = await sendOnChannel(channel, {
      organizationId,
      to,
      body: message.body,
      customerId: customer?.id ?? null,
      relatedEntityType: 'ScheduledMessage',
      relatedEntityId: message.id,
    })
    if (!result.sent) throw new Error(result.error || `Could not send on ${channel}`)
    return result
  }

  switch (message.channel) {
    case 'email': {
      const to = message.recipient?.trim() || customer?.email
      if (!to) throw new Error('No email address for this message')
      const from = await getOrgFromAddress(organizationId)
      await sendOrgMail(organizationId, {
        from,
        to,
        subject: message.subject?.trim() || '',
        html: toHtml(message.body),
      })
      return
    }

    case 'sms': {
      const rawTo = message.recipient?.trim() || customer?.phone
      if (!rawTo) throw new Error('No phone number for this message')

      const to = await normalizeOrgPhone(organizationId, rawTo)
      if (!to) throw new Error('Phone number is not in a format we can dial')

      await send('sms', to)
      return
    }

    case 'whatsapp': {
      const number = message.recipient?.trim() || customer?.phone
      if (!number) throw new Error('No WhatsApp number for this message')

      await send('whatsapp', number)
      return
    }

    case 'telegram': {
      const chatId = message.recipient?.trim() || customer?.telegramChatId
      if (!chatId) throw new Error('No Telegram chat linked for this message')

      await send('telegram', chatId)
      return
    }

    case 'in_app': {
      // The workshop's own bell, not the customer's inbox
      await notify({
        type: 'scheduled_message',
        title: message.subject?.trim() || message.body.slice(0, 80),
        message: message.body,
        entityType: 'ScheduledMessage',
        entityId: message.id,
        entityUrl: message.customerId
          ? `/customers/${message.customerId}`
          : '/messages?tab=scheduled',
        organizationId,
      })
      return
    }

    default:
      throw new Error(`Unknown message channel: ${message.channel}`)
  }
}

/**
 * When a repeating message goes out next, or null when it is done.
 * Keeps the wall-clock time of day and stops once past `endDate`.
 */
export function nextSendAt(
  current: Date,
  frequency: MessageFrequency | string,
  endDate: Date | null,
  now: Date
): Date | null {
  // Was its own switch, with the same setMonth overflow as the other four:
  // a monthly message scheduled on the 31st skipped a month and then moved
  // permanently. "once" and anything unrecognised still stop the series.
  if (!repeats(frequency)) return null

  // Skips missed periods, as the invoice and report schedulers do. The
  // staleness guard in the cron already stops a back-dated message being
  // *sent* late, so nothing reaches a customer either way -- but advancing a
  // single period took one tick per missed period to work through, and this
  // job runs every minute. A message back-dated a year spent six hours
  // walking the schedule forward a day at a time. Now it takes one tick.
  const next = nextRunSkippingMissed(current, frequency, now)

  if (endDate && next > endDate) return null
  return next
}
