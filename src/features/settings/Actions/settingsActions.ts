'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import type { SettingKey } from '../Schema/settingsSchema'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { demoGuardSettingKey } from '@/lib/demo'
import { armFeatureHints } from '../Lib/armFeatureHints'
import { maskSecretSettings, withoutUntouchedSecrets } from '@/lib/secret-settings'

export async function getSetting(key: SettingKey) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const setting = await tx.appSetting.findUnique({
          where: { organizationId_key: { organizationId, key } },
        })
        return setting?.value ?? null
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
      skipSubscriptionCheck: true,
    }
  )
}

export async function getSettings(keys?: SettingKey[]) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const where = keys ? { organizationId, key: { in: keys } } : { organizationId }

        const settings = await tx.appSetting.findMany({ where })

        const map: Record<string, string> = {}
        for (const s of settings) {
          map[s.key] = s.value
        }
        // Every caller hands this map to the browser. See lib/secret-settings.
        return maskSecretSettings(map)
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
      skipSubscriptionCheck: true,
    }
  )
}

export async function setSetting(key: SettingKey, value: string) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        demoGuardSettingKey(key)
        // A secret sent back still masked was not retyped: keep the stored one.
        if (!(key in withoutUntouchedSecrets({ [key]: value }))) {
          return tx.appSetting.findFirst({ where: { organizationId, key } })
        }
        await armFeatureHints(tx, organizationId, userId, { [key]: value })
        const setting = await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key } },
          update: { value },
          create: { userId, organizationId, key, value },
        })
        revalidatePath('/settings')
        return setting
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      skipSubscriptionCheck: true,
    }
  )
}

export async function setSettings(input: Record<string, string>) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        // Secrets sent back still masked were not retyped: keep the stored ones.
        const entries = withoutUntouchedSecrets(input)
        for (const key of Object.keys(entries)) demoGuardSettingKey(key)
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
        revalidatePath('/settings')
        return true
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      skipSubscriptionCheck: true,
    }
  )
}

export async function dismissLicenseExpiryBanner() {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: 'license.expiryDismissed' } },
          update: { value: 'true' },
          create: { userId, organizationId, key: 'license.expiryDismissed', value: 'true' },
        })
        revalidatePath('/')
        return { success: true }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      skipSubscriptionCheck: true,
    }
  )
}
