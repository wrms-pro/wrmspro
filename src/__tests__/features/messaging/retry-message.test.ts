/**
 * Sending a failed message again.
 *
 * The two guards are the point. Retrying a message that already went sends the
 * customer a duplicate, and retrying an inbound one is meaningless — both are
 * easy to reach from a UI that offers the button on the wrong row, so the
 * action refuses rather than trusting the caller.
 *
 * The third thing worth pinning down is that the original row is left alone.
 * The thread is a record of what happened; flipping the bounce to `sent` would
 * erase the part somebody may later need to explain.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { smsMessage, telegramMessage, $executeRaw, $transaction } = vi.hoisted(() => ({
  smsMessage: { findFirst: vi.fn(), update: vi.fn() },
  telegramMessage: { findFirst: vi.fn(), update: vi.fn() },
  $executeRaw: vi.fn(),
  $transaction: vi.fn(),
}))
vi.mock('@/lib/db', () => ({ db: { smsMessage, telegramMessage, $executeRaw, $transaction } }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { sendOnChannel } = vi.hoisted(() => ({ sendOnChannel: vi.fn() }))
vi.mock('@/lib/notifications/channels', () => ({ sendOnChannel }))

const { auditEntries } = vi.hoisted(() => ({ auditEntries: [] as unknown[] }))
vi.mock('@/lib/with-auth', () => ({
  withAuth: async (
    fn: (ctx: { organizationId: string; userId: string }) => Promise<unknown>,
    options?: { audit?: (arg: { ctx: unknown; result: unknown }) => unknown }
  ) => {
    try {
      const data = await fn({ organizationId: 'org-1', userId: 'user-1' })
      if (options?.audit) auditEntries.push(options.audit({ ctx: {}, result: data }))
      return { success: true, data }
    } catch (error) {
      return { success: false, error: (error as Error).message }
    }
  },
}))

import { db } from '@/lib/db'
import { retryFailedMessage } from '@/features/messaging/Actions/retryMessage'

function failedSms(overrides: Record<string, unknown> = {}) {
  smsMessage.findFirst.mockResolvedValue({
    id: 'sms-1',
    status: 'failed',
    direction: 'outbound',
    body: 'Your car is ready',
    toNumber: '+4712345678',
    customerId: 'cust-1',
    relatedEntityType: 'ServiceRecord',
    relatedEntityId: 'rec-1',
    ...overrides,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  auditEntries.length = 0
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  sendOnChannel.mockResolvedValue({ channel: 'sms', sent: true, providerMsgId: 'P-2' })
})

describe('retryFailedMessage', () => {
  it('sends the original body to the original recipient', async () => {
    failedSms()
    const result = await retryFailedMessage({ channel: 'sms', messageId: 'sms-1' })

    expect(result.success).toBe(true)
    expect(sendOnChannel).toHaveBeenCalledWith('sms', {
      organizationId: 'org-1',
      to: '+4712345678',
      body: 'Your car is ready',
      customerId: 'cust-1',
      // Carried over, so the resend is attached to the same job as the
      // original rather than floating loose in the thread.
      relatedEntityType: 'ServiceRecord',
      relatedEntityId: 'rec-1',
    })
  })

  it('leaves the failed row exactly as it is', async () => {
    failedSms()
    await retryFailedMessage({ channel: 'sms', messageId: 'sms-1' })

    // `sendOnChannel` writes a fresh row. Reviving this one would erase the
    // bounce, which is the half of the story worth keeping.
    expect(smsMessage.update).not.toHaveBeenCalled()
  })

  it('refuses a message that already went', async () => {
    failedSms({ status: 'sent' })
    const result = await retryFailedMessage({ channel: 'sms', messageId: 'sms-1' })

    expect(result.success).toBe(false)
    expect(result.error).toContain('duplicate')
    expect(sendOnChannel).not.toHaveBeenCalled()
  })

  it('refuses a queued message, which may still be in flight', async () => {
    failedSms({ status: 'queued' })
    const result = await retryFailedMessage({ channel: 'sms', messageId: 'sms-1' })

    expect(result.success).toBe(false)
    expect(result.error).toContain('not failed')
    expect(sendOnChannel).not.toHaveBeenCalled()
  })

  it('refuses an inbound message', async () => {
    failedSms({ direction: 'inbound' })
    const result = await retryFailedMessage({ channel: 'sms', messageId: 'sms-1' })

    expect(result.success).toBe(false)
    expect(result.error).toContain('Only a message we sent')
    expect(sendOnChannel).not.toHaveBeenCalled()
  })

  it('reports a second failure rather than claiming success', async () => {
    failedSms()
    sendOnChannel.mockResolvedValue({ channel: 'sms', sent: false, error: 'still invalid' })

    const result = await retryFailedMessage({ channel: 'sms', messageId: 'sms-1' })

    expect(result.success).toBe(false)
    expect(result.error).toBe('still invalid')
  })

  it('does not find a message belonging to another workshop', async () => {
    smsMessage.findFirst.mockResolvedValue(null)
    const result = await retryFailedMessage({ channel: 'sms', messageId: 'sms-1' })

    expect(result.success).toBe(false)
    expect(result.error).toContain('Message not found')
    expect(smsMessage.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'sms-1',
      organizationId: 'org-1',
    })
  })

  it('reads the Telegram table for a Telegram message', async () => {
    telegramMessage.findFirst.mockResolvedValue({
      id: 'tg-1',
      status: 'failed',
      direction: 'outbound',
      body: 'Ready',
      chatId: 'chat-9',
      customerId: 'cust-1',
      relatedEntityType: null,
      relatedEntityId: null,
    })
    sendOnChannel.mockResolvedValue({ channel: 'telegram', sent: true })

    const result = await retryFailedMessage({ channel: 'telegram', messageId: 'tg-1' })

    expect(result.success).toBe(true)
    expect(smsMessage.findFirst).not.toHaveBeenCalled()
    // The chat id is the recipient for this channel, not a phone number.
    expect(sendOnChannel).toHaveBeenCalledWith(
      'telegram',
      expect.objectContaining({ to: 'chat-9' })
    )
  })

  it('records the retry in the audit log', async () => {
    failedSms()
    await retryFailedMessage({ channel: 'sms', messageId: 'sms-1' })

    const entry = auditEntries[0] as { action: string; entityId: string; metadata: unknown }
    expect(entry.action).toBe('message.retry')
    expect(entry.entityId).toBe('sms-1')
    expect(entry.metadata).toMatchObject({ channel: 'sms', originalMessageId: 'sms-1' })
  })
})
