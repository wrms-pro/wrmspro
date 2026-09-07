'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { AppError, NotFoundError } from '@/lib/errors'
import { sendOnChannel } from '@/lib/notifications/channels'

/**
 * Send a failed message again.
 *
 * Until now a failed SMS or Telegram message left the workshop retyping it
 * from memory into a new one — the body was right there in the row, and the
 * only way to use it was to read it off the screen.
 *
 * ## A new row, not a revived one
 *
 * The retry sends through `sendOnChannel`, which writes a fresh queued row.
 * The failed one stays exactly as it is. That is deliberate: the thread is a
 * record of what happened, and "we tried at 09:14 and it bounced, then tried
 * again at 09:20 and it went" is the true story. Flipping the original row to
 * `sent` would erase the bounce, which is the part somebody may need to
 * explain later.
 */
const retrySchema = z.object({
  channel: z.enum(['sms', 'telegram']),
  messageId: z.string().min(1),
})

export async function retryFailedMessage(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = retrySchema.parse(input)

      // Read first, in its own transaction: `sendOnChannel` reaches the
      // network and must not run inside one.
      const original = await withTenant(organizationId, async (tx) => {
        if (data.channel === 'sms') {
          const row = await tx.smsMessage.findFirst({
            where: { id: data.messageId, organizationId },
            select: {
              id: true,
              status: true,
              direction: true,
              body: true,
              toNumber: true,
              customerId: true,
              relatedEntityType: true,
              relatedEntityId: true,
            },
          })
          return row && { ...row, to: row.toNumber }
        }
        const row = await tx.telegramMessage.findFirst({
          where: { id: data.messageId, organizationId },
          select: {
            id: true,
            status: true,
            direction: true,
            body: true,
            chatId: true,
            customerId: true,
            relatedEntityType: true,
            relatedEntityId: true,
          },
        })
        return row && { ...row, to: row.chatId }
      })

      if (!original) throw new NotFoundError('Message not found')

      // Only a failure is worth resending. Retrying a delivered message sends
      // the customer a duplicate, and retrying an inbound one is meaningless.
      if (original.direction !== 'outbound') {
        throw new AppError('VALIDATION_ERROR', 'Only a message we sent can be sent again')
      }
      if (original.status !== 'failed') {
        throw new AppError(
          'VALIDATION_ERROR',
          `This message is "${original.status}", not failed. Retrying it would send the customer a duplicate.`
        )
      }

      const result = await sendOnChannel(data.channel, {
        organizationId,
        to: original.to,
        body: original.body,
        customerId: original.customerId,
        relatedEntityType: original.relatedEntityType,
        relatedEntityId: original.relatedEntityId,
      })

      if (!result.sent) {
        throw new AppError('INTERNAL_ERROR', result.error || 'Could not send the message')
      }

      if (original.customerId) revalidatePath(`/customers/${original.customerId}`)
      revalidatePath('/messages')

      return {
        channel: data.channel,
        originalMessageId: original.id,
        customerId: original.customerId,
      }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.CUSTOMERS },
      ],
      audit: ({ result }) => ({
        action: 'message.retry',
        entity: 'Message',
        entityId: result.originalMessageId,
        details: { key: 'message_retry', params: { channel: result.channel } },
        metadata: {
          channel: result.channel,
          originalMessageId: result.originalMessageId,
          customerId: result.customerId,
        },
      }),
    }
  )
}
