/**
 * Sending on a channel, and recording that it happened.
 *
 * The bug this file exists for: `notifyCustomer` sent Telegram messages
 * without writing a `telegram_messages` row, while `dispatchScheduledMessage`
 * wrote one. `sendTelegramMessage` does not log either, so a message sent
 * through the router reached the customer and left no trace in the thread the
 * workshop reads. Nothing errored. Neither copy was wrong on its own terms —
 * they were only wrong compared to each other.
 *
 * So the assertions here are mostly about the row, not the send.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { smsMessage, telegramMessage, $executeRaw, $transaction } = vi.hoisted(() => ({
  smsMessage: { create: vi.fn(), update: vi.fn() },
  telegramMessage: { create: vi.fn(), update: vi.fn() },
  $executeRaw: vi.fn(),
  $transaction: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: { smsMessage, telegramMessage, $executeRaw, $transaction },
}))

const { sendOrgSms, getOrgSmsPhoneNumber, sendTelegramMessage, sendOrgWhatsapp } = vi.hoisted(
  () => ({
    sendOrgSms: vi.fn(),
    getOrgSmsPhoneNumber: vi.fn(),
    sendTelegramMessage: vi.fn(),
    sendOrgWhatsapp: vi.fn(),
  })
)

vi.mock('@/lib/sms', () => ({ sendOrgSms, getOrgSmsPhoneNumber, normalizeOrgPhone: vi.fn() }))
vi.mock('@/lib/telegram', () => ({ sendTelegramMessage }))
vi.mock('@/lib/whatsapp', () => ({ sendOrgWhatsapp }))

import { db } from '@/lib/db'
import { sendOnChannel } from '@/lib/notifications/channels'

const INPUT = {
  organizationId: 'org-1',
  to: '+4712345678',
  body: 'Your car is ready',
  customerId: 'cust-1',
  relatedEntityType: 'ServiceRecord',
  relatedEntityId: 'rec-1',
}

beforeEach(() => {
  vi.clearAllMocks()
  // After clearAllMocks, not before: clear wipes implementations.
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  getOrgSmsPhoneNumber.mockResolvedValue('+4790000000')
  smsMessage.create.mockResolvedValue({ id: 'sms-1' })
  smsMessage.update.mockResolvedValue({})
  telegramMessage.create.mockResolvedValue({ id: 'tg-1' })
  telegramMessage.update.mockResolvedValue({})
  sendOrgSms.mockResolvedValue({ providerMsgId: 'PROV-1' })
  sendTelegramMessage.mockResolvedValue({ messageId: 4242 })
  sendOrgWhatsapp.mockResolvedValue({})
})

describe('telegram', () => {
  it('records the message, which the router never used to', async () => {
    const result = await sendOnChannel('telegram', { ...INPUT, to: 'chat-99' })

    expect(result).toMatchObject({ channel: 'telegram', sent: true })
    expect(telegramMessage.create).toHaveBeenCalledTimes(1)
    const { data } = telegramMessage.create.mock.calls[0][0]
    expect(data).toMatchObject({
      direction: 'outbound',
      chatId: 'chat-99',
      body: INPUT.body,
      status: 'queued',
      organizationId: 'org-1',
      customerId: 'cust-1',
      // Without this the message is in the thread but attached to nothing, so
      // "what did we tell them about this job" has no answer.
      relatedEntityType: 'ServiceRecord',
      relatedEntityId: 'rec-1',
    })
  })

  it('writes the row before sending, not after', async () => {
    const order: string[] = []
    telegramMessage.create.mockImplementation(async () => {
      order.push('row')
      return { id: 'tg-1' }
    })
    sendTelegramMessage.mockImplementation(async () => {
      order.push('send')
      return { messageId: 1 }
    })

    await sendOnChannel('telegram', { ...INPUT, to: 'chat-99' })

    // The failure case is the one the row exists for. Written after the send,
    // it would never be written at all when the send throws.
    expect(order).toEqual(['row', 'send'])
  })

  it('marks the row failed and does not throw', async () => {
    sendTelegramMessage.mockRejectedValue(new Error('chat not found'))

    const result = await sendOnChannel('telegram', { ...INPUT, to: 'chat-99' })

    expect(result).toMatchObject({ channel: 'telegram', sent: false, error: 'chat not found' })
    expect(telegramMessage.update).toHaveBeenCalledWith({
      where: { id: 'tg-1' },
      data: { status: 'failed', errorMessage: 'chat not found' },
    })
  })

  it('records the provider id on success', async () => {
    await sendOnChannel('telegram', { ...INPUT, to: 'chat-99' })

    expect(telegramMessage.update).toHaveBeenCalledWith({
      where: { id: 'tg-1' },
      data: { status: 'sent', telegramMessageId: '4242' },
    })
  })
})

describe('sms', () => {
  it('queues, sends, then marks sent', async () => {
    const result = await sendOnChannel('sms', INPUT)

    expect(result).toMatchObject({ channel: 'sms', sent: true, providerMsgId: 'PROV-1' })
    expect(smsMessage.create.mock.calls[0][0].data).toMatchObject({
      status: 'queued',
      fromNumber: '+4790000000',
      toNumber: INPUT.to,
    })
    expect(smsMessage.update).toHaveBeenCalledWith({
      where: { id: 'sms-1' },
      data: { status: 'sent', providerMsgId: 'PROV-1' },
    })
  })

  it('marks the row failed and does not throw', async () => {
    sendOrgSms.mockRejectedValue(new Error('carrier rejected'))

    const result = await sendOnChannel('sms', INPUT)

    expect(result).toMatchObject({ channel: 'sms', sent: false, error: 'carrier rejected' })
    expect(smsMessage.update).toHaveBeenCalledWith({
      where: { id: 'sms-1' },
      data: { status: 'failed', errorMessage: 'carrier rejected' },
    })
  })

  it('writes no row at all when there is no number to send from', async () => {
    getOrgSmsPhoneNumber.mockResolvedValue(null)

    const result = await sendOnChannel('sms', INPUT)

    expect(result).toMatchObject({ sent: false })
    expect(result.error).toContain('not configured')
    // A queued row for a message that was never going to be attempted is a
    // permanent "queued" in the customer's thread.
    expect(smsMessage.create).not.toHaveBeenCalled()
  })
})

describe('whatsapp', () => {
  it('writes no row of its own', async () => {
    const result = await sendOnChannel('whatsapp', INPUT)

    expect(result).toMatchObject({ channel: 'whatsapp', sent: true })
    // `sendOrgWhatsapp` records the attempt itself, because it also decides
    // whether the 24-hour window allows free text or forces a template — and
    // that decision changes what is stored. A row here too would put two in
    // the thread for one message.
    expect(smsMessage.create).not.toHaveBeenCalled()
    expect(telegramMessage.create).not.toHaveBeenCalled()
    expect(sendOrgWhatsapp).toHaveBeenCalledWith(
      'org-1',
      expect.objectContaining({ to: INPUT.to, body: INPUT.body, customerId: 'cust-1' })
    )
  })

  it('reports a failure rather than throwing', async () => {
    sendOrgWhatsapp.mockRejectedValue(new Error('outside the 24 hour window'))

    const result = await sendOnChannel('whatsapp', INPUT)

    expect(result).toMatchObject({
      channel: 'whatsapp',
      sent: false,
      error: 'outside the 24 hour window',
    })
  })
})
