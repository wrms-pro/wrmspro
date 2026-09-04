/**
 * Unified customer notification router — Phase 5.
 *
 * Before this, every action that needed to reach a customer had to:
 *   1. Read the customer to find their phone / Telegram / WhatsApp thread.
 *   2. Check which provider is configured for the org.
 *   3. Duplicate the three-phase SMS pattern (queue → send → mark sent/failed),
 *      or the equivalent for Telegram / WhatsApp.
 *
 * That duplication was found in at least six action files. This module is
 * the single place that knows the channel routing rule, so changing it (e.g.
 * "prefer WhatsApp over SMS if both are available") happens in one file.
 *
 * ## What this is not
 *
 * This is not the provider library. `lib/sms.ts`, `lib/telegram.ts`, and
 * `lib/whatsapp/` still own the wire protocol. This is the router above them:
 * it reads the customer's record, decides which provider to use, and delegates.
 *
 * ## Transaction safety
 *
 * Calls to this function must happen OUTSIDE a withTenant block. It reaches
 * the network (SMS/Telegram/WhatsApp HTTP calls) and writing a queued row plus
 * marking it sent/failed requires its own transaction lifecycle — exactly the
 * three-phase pattern in smsActions.ts.
 */

import { withTenant } from '@/lib/tenant-db'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'notify-customer' })

export type NotifyCustomerChannel = 'sms' | 'telegram' | 'whatsapp' | 'none'

export type NotifyCustomerResult = {
  channel: NotifyCustomerChannel
  sent: boolean
  /** Provider message ID, if available. */
  providerMsgId?: string
  error?: string
}

export type NotifyCustomerOptions = {
  /** The customer to notify. */
  customerId: string
  organizationId: string
  /** Message body. Plain text; providers may render it differently. */
  body: string
  /** Optional: used to link the message to a job or other entity in the inbox. */
  relatedEntityType?: string
  relatedEntityId?: string
}

/**
 * Send a message to a customer via whichever channel is available.
 *
 * Channel priority (first available wins):
 *   1. WhatsApp — if the org has WhatsApp configured and the customer has a
 *      phone number with an active WhatsApp thread.
 *   2. Telegram — if the customer has a linked Telegram chat ID.
 *   3. SMS — if the org has SMS configured and the customer has a phone number.
 *   4. None — logged at warn level; caller decides whether to surface this.
 *
 * This function never throws. Errors are caught, logged, and returned in the
 * result so callers can decide whether to surface them.
 */
export async function notifyCustomer(
  options: NotifyCustomerOptions
): Promise<NotifyCustomerResult> {
  const { customerId, organizationId, body, relatedEntityType, relatedEntityId } = options

  try {
    // Read the customer and their messaging threads.
    const customer = await withTenant(organizationId, (tx) =>
      tx.customer.findFirst({
        where: { id: customerId, organizationId },
        select: {
          id: true,
          phone: true,
          whatsappMessages: {
            where: { direction: 'inbound' },
            select: { fromNumber: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          telegramMessages: {
            select: { chatId: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      })
    )

    if (!customer) {
      log.warn('notifyCustomer: customer not found', { customerId, organizationId })
      return { channel: 'none', sent: false, error: 'Customer not found' }
    }

    // ── 1. Try WhatsApp ──────────────────────────────────────────────────────
    if (customer.whatsappMessages[0]?.fromNumber) {
      try {
        const { sendOrgWhatsapp } = await import('@/lib/whatsapp')
        await sendOrgWhatsapp(organizationId, {
          to: customer.whatsappMessages[0].fromNumber,
          body,
          customerId,
          relatedEntityType,
          relatedEntityId,
        })
        return { channel: 'whatsapp', sent: true }
      } catch (err) {
        log.warn('notifyCustomer: WhatsApp failed, falling through to next channel', { err })
      }
    }

    // ── 2. Try Telegram ───────────────────────────────────────────────────────
    if (customer.telegramMessages[0]?.chatId) {
      try {
        const { sendTelegramMessage } = await import('@/lib/telegram')
        await sendTelegramMessage(organizationId, {
          chatId: customer.telegramMessages[0].chatId,
          text: body,
        })
        return { channel: 'telegram', sent: true }
      } catch (err) {
        log.warn('notifyCustomer: Telegram failed, falling through to SMS', { err })
      }
    }

    // ── 3. Try SMS ────────────────────────────────────────────────────────────
    if (customer.phone) {
      try {
        const { sendOrgSms, getOrgSmsPhoneNumber, normalizeOrgPhone } = await import('@/lib/sms')

        const fromNumber = await getOrgSmsPhoneNumber(organizationId)
        if (!fromNumber) {
          return { channel: 'none', sent: false, error: 'SMS not configured for this organisation' }
        }

        const normalizedTo = await normalizeOrgPhone(organizationId, customer.phone)
        if (!normalizedTo) {
          return {
            channel: 'none',
            sent: false,
            error: 'Customer phone cannot be normalised to E.164',
          }
        }

        // Three-phase pattern: queue → send → mark sent/failed
        const message = await withTenant(organizationId, (tx) =>
          tx.smsMessage.create({
            data: {
              direction: 'outbound',
              fromNumber,
              toNumber: normalizedTo,
              body,
              status: 'queued',
              organizationId,
              customerId,
              relatedEntityType,
              relatedEntityId,
            },
          })
        )

        try {
          const result = await sendOrgSms(organizationId, { to: normalizedTo, body })
          await withTenant(organizationId, (tx) =>
            tx.smsMessage.update({
              where: { id: message.id },
              data: { status: 'sent', providerMsgId: result.providerMsgId },
            })
          )
          return { channel: 'sms', sent: true, providerMsgId: result.providerMsgId }
        } catch (sendErr) {
          const errorMessage = sendErr instanceof Error ? sendErr.message : 'Unknown error'
          await withTenant(organizationId, (tx) =>
            tx.smsMessage.update({
              where: { id: message.id },
              data: { status: 'failed', errorMessage },
            })
          )
          return { channel: 'sms', sent: false, error: errorMessage }
        }
      } catch (err) {
        const error = err instanceof Error ? err.message : 'Unknown SMS error'
        log.error('notifyCustomer: SMS failed', { err })
        return { channel: 'sms', sent: false, error }
      }
    }

    // ── 4. No channel available ───────────────────────────────────────────────
    log.warn('notifyCustomer: no messaging channel available', { customerId, organizationId })
    return {
      channel: 'none',
      sent: false,
      error: 'No messaging channel available for this customer',
    }
  } catch (err) {
    const error = err instanceof Error ? err.message : 'Unknown error'
    log.error('notifyCustomer: unexpected error', { err })
    return { channel: 'none', sent: false, error }
  }
}
