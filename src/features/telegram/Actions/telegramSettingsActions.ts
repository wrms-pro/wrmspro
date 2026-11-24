'use server'

import crypto from 'crypto'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { demoGuard } from '@/lib/demo'
import { ALL_ORG_TELEGRAM_KEYS, ORG_TELEGRAM_KEYS } from '../Schema/telegramSettingsSchema'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { armFeatureHints } from '@/features/settings/Lib/armFeatureHints'
import {
  getTelegramBotInfo,
  setTelegramWebhook,
  deleteTelegramWebhook,
  sendTelegramMessage,
} from '@/lib/telegram'
import { requireFeature } from '@/lib/features'
import { logger } from '@/lib/logger'
import { maskSecretSettings, withoutUntouchedSecrets } from '@/lib/secret-settings'
import { AppError } from '@/lib/errors'

const log = logger.child({ component: 'telegram' })

export async function getTelegramSettings() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const settings = await tx.appSetting.findMany({
          where: { organizationId, key: { in: ALL_ORG_TELEGRAM_KEYS } },
        })
        const map: Record<string, string> = {}
        for (const s of settings) {
          map[s.key] = s.value
        }
        // The bot token stays on the server; the webhook secret is shown on
        // purpose. See lib/secret-settings.
        return maskSecretSettings(map)
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function setTelegramSettings(settings: { botToken: string }) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        demoGuard()
        await requireFeature(organizationId, 'telegram')

        // Reconnecting without retyping the token sends back its mask; use the
        // stored token, which is what the owner meant.
        let botToken = settings.botToken
        if (
          !(
            ORG_TELEGRAM_KEYS.TELEGRAM_BOT_TOKEN in
            withoutUntouchedSecrets({ [ORG_TELEGRAM_KEYS.TELEGRAM_BOT_TOKEN]: botToken })
          )
        ) {
          const stored = await tx.appSetting.findFirst({
            where: { organizationId, key: ORG_TELEGRAM_KEYS.TELEGRAM_BOT_TOKEN },
            select: { value: true },
          })
          if (!stored?.value) throw new AppError('VALIDATION_ERROR', 'Enter the bot token.')
          botToken = stored.value
        }

        // Validate bot token by calling getMe
        const botInfo = await getTelegramBotInfo(botToken)

        // Generate webhook secret
        const webhookSecret = crypto.randomUUID()

        // Build webhook URL
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.VERCEL_URL || ''
        const webhookUrl = `${appUrl}/api/webhooks/telegram/${organizationId}?secret=${webhookSecret}`

        // Register webhook with Telegram
        await setTelegramWebhook(botToken, webhookUrl, webhookSecret)

        // Save all settings via upsert (auto-enable when connecting)
        const entries: Record<string, string> = {
          [ORG_TELEGRAM_KEYS.TELEGRAM_ENABLED]: 'true',
          [ORG_TELEGRAM_KEYS.TELEGRAM_BOT_TOKEN]: botToken,
          [ORG_TELEGRAM_KEYS.TELEGRAM_BOT_USERNAME]: botInfo.username,
          [ORG_TELEGRAM_KEYS.TELEGRAM_WEBHOOK_SECRET]: webhookSecret,
        }

        // Connecting a bot switches Telegram on, which is the same event as
        // ticking the toggle and deserves the same note about the new link.
        await armFeatureHints(tx, organizationId, userId, entries)

        // Sequential, not a batch. The enclosing tenant transaction provides the
        // atomicity the batch was there for, and a transaction client has no
        // $transaction to nest. The results were discarded either way.
        for (const [key, value] of Object.entries(entries)) {
          await tx.appSetting.upsert({
            where: { organizationId_key: { organizationId, key } },
            update: { value },
            create: { userId, organizationId, key, value },
          })
        }

        revalidatePath('/settings/telegram')
        return { botUsername: botInfo.username }
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.SETTINGS,
        },
      ],
    }
  )
}

export async function testTelegramSend(input: { chatId: string; message: string }) {
  return withAuth(
    async ({ organizationId }) => {
      demoGuard()
      await requireFeature(organizationId, 'telegram')

      if (!input.chatId?.trim()) {
        throw new Error('Please enter a chat ID to send the test message to')
      }

      // No withTenant: this action has no database work of its own. Wrapping it
      // opened a transaction that issued one SET LOCAL and then held a
      // connection for the length of an HTTP call to Telegram.
      await sendTelegramMessage(organizationId, {
        chatId: input.chatId.trim(),
        text:
          input.message?.trim() ||
          'Test message from WRMS Pro -- your Telegram bot is configured correctly.',
      })

      return { sentTo: input.chatId.trim() }
    },
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.SETTINGS,
        },
      ],
    }
  )
}

export async function disconnectTelegram() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        demoGuard()
        // Get current bot token to delete webhook
        const tokenSetting = await tx.appSetting.findUnique({
          where: {
            organizationId_key: {
              organizationId,
              key: ORG_TELEGRAM_KEYS.TELEGRAM_BOT_TOKEN,
            },
          },
        })

        if (tokenSetting?.value) {
          try {
            await deleteTelegramWebhook(tokenSetting.value)
          } catch (error) {
            // Log but continue — we still want to remove local settings
            log.error('Could not delete Telegram webhook on disconnect', { err: error })
          }
        }

        // Remove all telegram settings
        await tx.appSetting.deleteMany({
          where: {
            organizationId,
            key: { in: ALL_ORG_TELEGRAM_KEYS },
          },
        })

        revalidatePath('/settings/telegram')
        return { disconnected: true }
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.SETTINGS,
        },
      ],
    }
  )
}
