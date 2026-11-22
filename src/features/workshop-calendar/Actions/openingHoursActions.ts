'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { defaultWeek, parseWeekHours, type WeekHours } from '../Lib/calendar'
import { weekHoursSchema } from '../Schema/calendarSchema'

const MANAGE = [{ action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS }]

function revalidate() {
  revalidatePath('/settings/opening-hours')
  revalidatePath('/workboard')
  revalidatePath('/book')
}

export async function getOpeningHours() {
  return withAuth(
    async ({ organizationId }): Promise<WeekHours> =>
      withTenant(organizationId, async (tx) => {
        const row = await tx.appSetting.findUnique({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.OPENING_HOURS } },
        })
        return parseWeekHours(row?.value, defaultWeek())
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function saveOpeningHours(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const data = weekHoursSchema.parse(input)

      return withTenant(organizationId, async (tx) => {
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.OPENING_HOURS } },
          create: {
            userId,
            organizationId,
            key: SETTING_KEYS.OPENING_HOURS,
            value: JSON.stringify(data),
          },
          update: {
            value: JSON.stringify(data),
          },
        })

        revalidate()
        return data
      })
    },
    {
      requiredPermissions: MANAGE,
      audit: () => ({
        action: 'settings.openingHours.update',
        entity: 'AppSetting',
        entityId: SETTING_KEYS.OPENING_HOURS,
        message: 'Updated weekly opening hours',
      }),
    }
  )
}

export async function setClosuresEnabled(enabled: boolean) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.CLOSURES_ENABLED } },
          create: {
            userId,
            organizationId,
            key: SETTING_KEYS.CLOSURES_ENABLED,
            value: String(enabled),
          },
          update: {
            value: String(enabled),
          },
        })

        revalidate()
        return { enabled }
      }),
    {
      requiredPermissions: MANAGE,
      audit: () => ({
        action: 'settings.closuresEnabled.update',
        entity: 'AppSetting',
        entityId: SETTING_KEYS.CLOSURES_ENABLED,
        message: `${enabled ? 'Enabled' : 'Disabled'} closed days and leave`,
      }),
    }
  )
}
