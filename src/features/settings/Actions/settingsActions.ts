'use server'

import { db } from '@/lib/db'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import type { SettingKey } from '../Schema/settingsSchema'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { demoGuardSettingKey } from '@/lib/demo'
import { armFeatureHints } from '../Lib/armFeatureHints'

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
        return map
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function setSetting(key: SettingKey, value: string) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        demoGuardSettingKey(key)
        await armFeatureHints(db, organizationId, userId, { [key]: value })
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
    }
  )
}

export async function setSettings(entries: Record<string, string>) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        for (const key of Object.keys(entries)) demoGuardSettingKey(key)
        await armFeatureHints(db, organizationId, userId, entries)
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
    }
  )
}
