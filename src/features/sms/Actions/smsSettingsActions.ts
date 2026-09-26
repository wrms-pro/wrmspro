'use server'

import { randomBytes } from 'crypto'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import { revalidatePath } from 'next/cache'
import { ALL_ORG_SMS_KEYS, ORG_SMS_KEYS } from '../Schema/smsSettingsSchema'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { sendOrgSms } from '@/lib/sms'
import { demoGuard } from '@/lib/demo'
import { maskSecretSettings, withoutUntouchedSecrets } from '@/lib/secret-settings'

export async function getSmsSettings() {
  return withAuth(
    async ({ organizationId }) => {
      const settings = await withTenant(organizationId, (tx) =>
        tx.appSetting.findMany({
          where: { organizationId, key: { in: ALL_ORG_SMS_KEYS } },
        })
      )
      const map: Record<string, string> = {}
      for (const s of settings) {
        map[s.key] = s.value
      }
      // Auth tokens and API secrets stay on the server. See lib/secret-settings.
      return maskSecretSettings(map)
    },
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function setSmsSettings(entries: Record<string, string>) {
  return withAuth(
    async ({ userId, organizationId }) => {
      demoGuard()
      // One transaction for the read and the writes. The read decides whether
      // a webhook secret gets generated, and two concurrent saves that both
      // read "no secret yet" would otherwise each generate one, the second
      // silently invalidating every webhook URL handed to the provider under
      // the first.
      //
      // Sequential rather than a batch array: withTenant already opens the
      // transaction and Prisma does not nest. The array form never bought
      // concurrency -- one connection runs one statement at a time.
      await withTenant(organizationId, async (tx) => {
        // Auto-generate webhook secret if not already set
        const existing = await tx.appSetting.findUnique({
          where: {
            organizationId_key: {
              organizationId,
              key: ORG_SMS_KEYS.SMS_WEBHOOK_SECRET,
            },
          },
        })

        if (!existing?.value) {
          entries[ORG_SMS_KEYS.SMS_WEBHOOK_SECRET] = randomBytes(24).toString('hex')
        }

        // A token or secret sent back still masked was not retyped.
        for (const [key, value] of Object.entries(withoutUntouchedSecrets(entries))) {
          await tx.appSetting.upsert({
            where: { organizationId_key: { organizationId, key } },
            update: { value },
            create: { userId, organizationId, key, value },
          })
        }
      })
      revalidatePath('/settings/sms')
      return true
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

export async function testSmsSend(testPhone: string) {
  return withAuth(
    async ({ organizationId }) => {
      demoGuard()
      if (!testPhone?.trim()) {
        throw new Error('Please enter a phone number to send the test SMS to')
      }

      const result = await sendOrgSms(organizationId, {
        to: testPhone.trim(),
        body: 'SMS test from WRMS Pro — your SMS provider is configured correctly.',
      })

      return { sentTo: result.to }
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
