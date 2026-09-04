import { NextResponse } from 'next/server'
import { secretsMatch } from '@/lib/constant-time'
import { withTenant } from '@/lib/tenant-db'
import { ORG_TELEGRAM_KEYS } from '@/features/telegram/Schema/telegramSettingsSchema'
import { sendTelegramMessage } from '@/lib/telegram'
import { notify } from '@/lib/notify'
import { requestLogger } from '@/lib/request-context'

interface TelegramUpdate {
  message?: {
    message_id: number
    chat: { id: number; first_name?: string; username?: string }
    from?: { id: number; first_name?: string; username?: string }
    text?: string
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ organizationId: string }> }
) {
  const { organizationId } = await params

  try {
    // Validate webhook secret from header
    const secretHeader = request.headers.get('x-telegram-bot-api-secret-token')

    if (!secretHeader) {
      // Return 200 to prevent Telegram retries
      return NextResponse.json({ ok: true })
    }

    const secretSetting = await withTenant(organizationId, (tx) =>
      tx.appSetting.findUnique({
        where: {
          organizationId_key: {
            organizationId,
            key: ORG_TELEGRAM_KEYS.TELEGRAM_WEBHOOK_SECRET,
          },
        },
      })
    )

    // Constant time. A plain !== leaks the secret through response timing to
    // anyone allowed to guess repeatedly, and this endpoint is public by
    // necessity since Telegram has to reach it.
    if (!secretSetting?.value || !secretsMatch(secretSetting.value, secretHeader)) {
      return NextResponse.json({ ok: true })
    }

    // Parse the Telegram Update
    const update = (await request.json()) as TelegramUpdate
    const msg = update.message

    if (!msg?.text || !msg.chat?.id) {
      return NextResponse.json({ ok: true })
    }

    const chatId = String(msg.chat.id)
    const text = msg.text
    const telegramMessageId = String(msg.message_id)

    // Handle /start deep-link command: /start {customerId}
    if (text.startsWith('/start ')) {
      const customerId = text.slice(7).trim()
      if (customerId) {
        await handleStartCommand(organizationId, chatId, customerId, msg.chat.first_name)
      }
      return NextResponse.json({ ok: true })
    }

    // Regular message: find customer by telegramChatId
    // One transaction: the message row records who it came from, so the
    // customer lookup and the write that uses it belong together.
    const { customer, message } = await withTenant(organizationId, async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { organizationId, telegramChatId: chatId },
        select: { id: true, name: true },
      })

      const message = await tx.telegramMessage.create({
        data: {
          direction: 'inbound',
          chatId,
          body: text,
          status: 'received',
          telegramMessageId,
          organizationId,
          customerId: customer?.id,
        },
      })
      return { customer, message }
    })

    // Send in-app notification
    const senderName = msg.from?.first_name || msg.chat.first_name || 'Unknown'

    await notify({
      organizationId,
      type: 'telegram_inbound',
      title: 'New Telegram message',
      message: customer
        ? `${customer.name}: ${text.slice(0, 100)}`
        : `${senderName}: ${text.slice(0, 100)}`,
      entityType: 'telegram_message',
      entityId: message.id,
      entityUrl: customer
        ? `/messages?tab=telegram&customerId=${customer.id}`
        : '/settings/providers?tab=telegram',
    })

    return NextResponse.json({ ok: true })
  } catch (error) {
    ;(await requestLogger({ route: 'webhooks/telegram', organizationId })).error(
      'Telegram update failed',
      { err: error }
    )
    // Always return 200 to prevent Telegram retries
    return NextResponse.json({ ok: true })
  }
}

async function handleStartCommand(
  organizationId: string,
  chatId: string,
  customerId: string,
  firstName?: string
) {
  // Verify the customer belongs to this organisation and link the chat in one
  // transaction. The confirmation message below is a call to Telegram and stays
  // outside it.
  const customer = await withTenant(organizationId, async (tx) => {
    const found = await tx.customer.findFirst({
      where: { id: customerId, organizationId },
      select: { id: true, name: true },
    })
    if (!found) return null

    await tx.customer.update({
      where: { id: found.id },
      data: { telegramChatId: chatId },
    })
    return found
  })

  if (!customer) {
    return
  }

  // Send confirmation message back
  try {
    await sendTelegramMessage(organizationId, {
      chatId,
      text: `Hi ${firstName || customer.name}! Your Telegram is now linked to your account. You will receive messages here.`,
    })
  } catch (error) {
    ;(await requestLogger({ route: 'webhooks/telegram', organizationId })).error(
      'Could not send Telegram confirmation',
      { err: error }
    )
  }
}
