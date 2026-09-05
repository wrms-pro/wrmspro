import 'server-only'
import { withTenant } from '@/lib/tenant-db'

/**
 * Sending on a channel, and recording that it happened.
 *
 * ## Why this exists
 *
 * Two callers reached customers on SMS, Telegram and WhatsApp:
 * `notifyCustomer`, which picks the best available channel, and
 * `dispatchScheduledMessage`, which obeys the one the workshop chose. Picking
 * and obeying are genuinely different, so they stay separate — but both had
 * their own copy of the *mechanics*, and the two copies disagreed.
 *
 * The disagreement was not cosmetic. `dispatchScheduledMessage` wrote a
 * `telegram_messages` row before sending; `notifyCustomer` wrote nothing at
 * all, because `sendTelegramMessage` does not log either. So a Telegram
 * message sent through the router reached the customer and left no trace in
 * the conversation the workshop reads — the thread simply had a gap where a
 * message had been. Nothing errored. Nothing could have caught it, because
 * neither copy was wrong on its own terms.
 *
 * One implementation per channel, here, is what stops that recurring.
 *
 * ## The three phases, and why the row comes first
 *
 * A queued row is written *before* the send, marked `sent` or `failed`
 * afterwards. The order matters: the failure case is the one the row exists
 * for, and writing it after a throw means never writing it. Each phase takes
 * its own transaction for the same reason — one transaction around the whole
 * thing would roll the `failed` row back on the way out through the catch,
 * losing the record in exactly the case it was written for.
 *
 * This must therefore be called from outside a `withTenant` block. It reaches
 * the network, which `check:network-in-tx` will refuse inside one.
 */

export type ChannelId = 'sms' | 'telegram' | 'whatsapp'

export interface ChannelSend {
  organizationId: string
  /** Already resolved: a phone number, a chat id. Not a customer. */
  to: string
  body: string
  customerId?: string | null
  /** What this message is about, for the conversation view and for audit. */
  relatedEntityType?: string | null
  relatedEntityId?: string | null
}

export interface ChannelResult {
  channel: ChannelId
  sent: boolean
  providerMsgId?: string
  /** Present when `sent` is false. Never thrown — callers decide. */
  error?: string
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error'
}

/**
 * Send on one channel and record it.
 *
 * Never throws: a delivery failure is a result, not an exception, because
 * every caller has something better to do with it than unwind — the scheduler
 * records the reason on its row, the router falls through to the next channel.
 */
export async function sendOnChannel(
  channel: ChannelId,
  input: ChannelSend
): Promise<ChannelResult> {
  switch (channel) {
    case 'sms':
      return sendSms(input)
    case 'telegram':
      return sendTelegram(input)
    case 'whatsapp':
      return sendWhatsapp(input)
  }
}

async function sendSms(input: ChannelSend): Promise<ChannelResult> {
  const { organizationId, to, body } = input
  const { sendOrgSms, getOrgSmsPhoneNumber } = await import('@/lib/sms')

  let fromNumber: string | null
  try {
    fromNumber = await getOrgSmsPhoneNumber(organizationId)
  } catch (error) {
    return { channel: 'sms', sent: false, error: reason(error) }
  }
  if (!fromNumber) {
    return { channel: 'sms', sent: false, error: 'SMS phone number is not configured' }
  }

  const logged = await withTenant(organizationId, (tx) =>
    tx.smsMessage.create({
      data: {
        direction: 'outbound',
        fromNumber,
        toNumber: to,
        body,
        status: 'queued',
        organizationId,
        customerId: input.customerId ?? null,
        relatedEntityType: input.relatedEntityType ?? null,
        relatedEntityId: input.relatedEntityId ?? null,
      },
    })
  )

  try {
    const result = await sendOrgSms(organizationId, { to, body })
    await withTenant(organizationId, (tx) =>
      tx.smsMessage.update({
        where: { id: logged.id },
        data: { status: 'sent', providerMsgId: result?.providerMsgId ?? null },
      })
    )
    return { channel: 'sms', sent: true, providerMsgId: result?.providerMsgId }
  } catch (error) {
    const errorMessage = reason(error)
    await withTenant(organizationId, (tx) =>
      tx.smsMessage.update({
        where: { id: logged.id },
        data: { status: 'failed', errorMessage },
      })
    )
    return { channel: 'sms', sent: false, error: errorMessage }
  }
}

async function sendTelegram(input: ChannelSend): Promise<ChannelResult> {
  const { organizationId, to: chatId, body } = input
  const { sendTelegramMessage } = await import('@/lib/telegram')

  // The row that `notifyCustomer` never wrote. Without it a Telegram message
  // reaches the customer and is absent from the thread the workshop reads.
  const logged = await withTenant(organizationId, (tx) =>
    tx.telegramMessage.create({
      data: {
        direction: 'outbound',
        chatId,
        body,
        status: 'queued',
        organizationId,
        customerId: input.customerId ?? null,
        relatedEntityType: input.relatedEntityType ?? null,
        relatedEntityId: input.relatedEntityId ?? null,
      },
    })
  )

  try {
    const result = await sendTelegramMessage(organizationId, { chatId, text: body })
    await withTenant(organizationId, (tx) =>
      tx.telegramMessage.update({
        where: { id: logged.id },
        data: { status: 'sent', telegramMessageId: String(result.messageId) },
      })
    )
    return { channel: 'telegram', sent: true, providerMsgId: String(result.messageId) }
  } catch (error) {
    const errorMessage = reason(error)
    await withTenant(organizationId, (tx) =>
      tx.telegramMessage.update({
        where: { id: logged.id },
        data: { status: 'failed', errorMessage },
      })
    )
    return { channel: 'telegram', sent: false, error: errorMessage }
  }
}

async function sendWhatsapp(input: ChannelSend): Promise<ChannelResult> {
  const { organizationId, to, body } = input
  const { sendOrgWhatsapp } = await import('@/lib/whatsapp')

  // No queued row here, and deliberately not for symmetry's sake:
  // `sendOrgWhatsapp` records the attempt itself, because it also decides
  // whether the 24-hour window allows free text or forces a template — and
  // that decision changes what is stored. Writing a row here as well would
  // put two rows in the thread for one message.
  try {
    const result = await sendOrgWhatsapp(organizationId, {
      to,
      body,
      customerId: input.customerId ?? undefined,
      relatedEntityType: input.relatedEntityType ?? undefined,
      relatedEntityId: input.relatedEntityId ?? undefined,
    })
    return {
      channel: 'whatsapp',
      sent: true,
      providerMsgId: (result as { providerMsgId?: string })?.providerMsgId,
    }
  } catch (error) {
    return { channel: 'whatsapp', sent: false, error: reason(error) }
  }
}
