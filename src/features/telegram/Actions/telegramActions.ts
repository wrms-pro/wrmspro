'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { sendTelegramMessage } from '@/lib/telegram'
import { requireFeature } from '@/lib/features'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { demoGuard } from '@/lib/demo'

export async function sendTelegramToCustomer(input: {
  customerId: string
  body: string
  relatedEntityType?: string
  relatedEntityId?: string
}) {
  return withAuth(
    async ({ organizationId }) => {
      demoGuard()
      await requireFeature(organizationId, 'telegram')

      // Three phases, the same shape as the SMS action and for the same two
      // reasons: the queued row exists so a failed send leaves a trace, and one
      // transaction around everything would roll that row back on the way out
      // through the catch. The send is also a network call to Telegram, which
      // no transaction should be held open across.
      const { customer, chatId, message } = await withTenant(organizationId, async (tx) => {
        const customer = await tx.customer.findFirst({
          where: { id: input.customerId, organizationId },
          select: { id: true, telegramChatId: true, name: true },
        })

        if (!customer) throw new Error('Customer not found')
        if (!customer.telegramChatId) {
          throw new Error('Customer has no Telegram chat linked')
        }

        const message = await tx.telegramMessage.create({
          data: {
            direction: 'outbound',
            chatId: customer.telegramChatId,
            body: input.body,
            status: 'queued',
            organizationId,
            customerId: customer.id,
            relatedEntityType: input.relatedEntityType,
            relatedEntityId: input.relatedEntityId,
          },
        })

        // chatId travels separately because the narrowing from the guard above
        // does not survive the return type: telegramChatId is `string | null` on
        // the row, and the check that made it a string is inside this closure.
        return { customer, chatId: customer.telegramChatId, message }
      })

      try {
        const result = await sendTelegramMessage(organizationId, {
          chatId,
          text: input.body,
        })

        await withTenant(organizationId, (tx) =>
          tx.telegramMessage.update({
            where: { id: message.id },
            data: {
              status: 'sent',
              telegramMessageId: String(result.messageId),
            },
          })
        )

        return {
          id: message.id,
          status: 'sent' as const,
          customerName: customer.name,
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'

        await withTenant(organizationId, (tx) =>
          tx.telegramMessage.update({
            where: { id: message.id },
            data: { status: 'failed', errorMessage },
          })
        )

        throw new Error(`Failed to send Telegram message: ${errorMessage}`)
      }
    },
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.CUSTOMERS,
        },
      ],
      audit: ({ result }) => ({
        action: 'telegram.send',
        entity: 'TelegramMessage',
        entityId: result.id,
        details: { key: 'telegram_send', params: { name: result.customerName } },
        metadata: { messageId: result.id },
      }),
    }
  )
}

export async function getTelegramConversation(
  customerId: string,
  cursor?: string,
  limit: number = 50
) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        // The view needs the person as well as the thread: their name for the
        // header and their chat id to reply to.
        const customer = await tx.customer.findFirst({
          where: { id: customerId, organizationId },
          select: { name: true, telegramChatId: true },
        })

        const messages = await tx.telegramMessage.findMany({
          where: {
            organizationId,
            customerId,
          },
          orderBy: { createdAt: 'desc' },
          take: limit + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          select: {
            id: true,
            direction: true,
            body: true,
            status: true,
            errorMessage: true,
            createdAt: true,
            chatId: true,
          },
        })

        const hasMore = messages.length > limit
        const items = hasMore ? messages.slice(0, limit) : messages

        return {
          messages: items.reverse(),
          nextCursor: hasMore ? items[items.length - 1]?.id : null,
          customerName: customer?.name ?? '',
          telegramChatId: customer?.telegramChatId ?? null,
        }
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.READ,
          subject: PermissionSubject.CUSTOMERS,
        },
      ],
    }
  )
}

export async function deleteTelegramMessage(messageId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const message = await tx.telegramMessage.findFirst({
          where: { id: messageId, organizationId },
        })
        if (!message) throw new Error('Message not found')

        await tx.telegramMessage.delete({ where: { id: messageId } })
        return { deleted: true }
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.DELETE,
          subject: PermissionSubject.CUSTOMERS,
        },
      ],
    }
  )
}

export async function deleteTelegramConversation(customerId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const customer = await tx.customer.findFirst({
          where: { id: customerId, organizationId },
          select: { id: true },
        })
        if (!customer) throw new Error('Customer not found')

        const { count } = await tx.telegramMessage.deleteMany({
          where: { organizationId, customerId },
        })

        return { deleted: count }
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.DELETE,
          subject: PermissionSubject.CUSTOMERS,
        },
      ],
    }
  )
}

// getRecentTelegramThreads is in telegramThreadActions.ts to keep this file under 200 lines
