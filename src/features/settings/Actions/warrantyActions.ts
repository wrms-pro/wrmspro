'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { SETTING_KEYS } from '../Schema/settingsSchema'
import {
  readWarrantyDefaults,
  WARRANTY_SETTING_KEYS,
  type WarrantyDefaults,
} from '../Lib/warrantyDefaults'
import { WARRANTY_NONE, type WarrantyChoice } from '@/lib/warranty'

const MANAGE = [{ action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS }]

const saveWarrantySchema = z.object({
  status: z.enum([WARRANTY_NONE, 'included', 'not_included']),
  defaultMonths: z.number().int().positive().nullable().optional(),
  defaultMileage: z.number().int().positive().nullable().optional(),
  includedTerms: z.string().max(2000).default(''),
  notIncludedText: z.string().max(2000).default(''),
  applyToQuotes: z.boolean().default(true),
  applyToWorkOrders: z.boolean().default(true),
})

export type SaveWarrantyInput = z.infer<typeof saveWarrantySchema>

export async function getWarrantySettings() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const rows = await tx.appSetting.findMany({
          where: {
            organizationId,
            key: { in: [...WARRANTY_SETTING_KEYS, SETTING_KEYS.UNIT_SYSTEM] },
          },
        })

        const map: Record<string, string | undefined> = {}
        for (const r of rows) {
          map[r.key] = r.value
        }

        const defaults = readWarrantyDefaults(map)
        const unitSystem = map[SETTING_KEYS.UNIT_SYSTEM] || 'metric'

        return {
          defaults,
          unitSystem,
        }
      }),
    {
      requiredPermissions: MANAGE,
    }
  )
}

export async function saveWarrantySettings(rawInput: SaveWarrantyInput) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const parsed = saveWarrantySchema.parse(rawInput)

      return withTenant(organizationId, async (tx) => {
        const updates: Array<{ key: string; value: string }> = [
          {
            key: SETTING_KEYS.WARRANTY_DEFAULT_STATUS,
            value: parsed.status,
          },
          {
            key: SETTING_KEYS.WARRANTY_DEFAULT_MONTHS,
            value: parsed.defaultMonths ? String(parsed.defaultMonths) : '',
          },
          {
            key: SETTING_KEYS.WARRANTY_DEFAULT_MILEAGE,
            value: parsed.defaultMileage ? String(parsed.defaultMileage) : '',
          },
          {
            key: SETTING_KEYS.WARRANTY_DEFAULT_TERMS,
            value: parsed.includedTerms.trim(),
          },
          {
            key: SETTING_KEYS.WARRANTY_NOT_INCLUDED_TEXT,
            value: parsed.notIncludedText.trim(),
          },
          {
            key: SETTING_KEYS.WARRANTY_APPLY_TO_QUOTES,
            value: String(parsed.applyToQuotes),
          },
          {
            key: SETTING_KEYS.WARRANTY_APPLY_TO_WORK_ORDERS,
            value: String(parsed.applyToWorkOrders),
          },
        ]

        for (const item of updates) {
          await tx.appSetting.upsert({
            where: {
              organizationId_key: {
                organizationId,
                key: item.key,
              },
            },
            create: {
              userId,
              organizationId,
              key: item.key,
              value: item.value,
            },
            update: {
              value: item.value,
            },
          })
        }

        revalidatePath('/settings/warranty')
        revalidatePath('/quotes')
        revalidatePath('/work-orders')

        return { success: true }
      })
    },
    {
      requiredPermissions: MANAGE,
      audit: () => ({
        action: 'settings.warranty.update',
        entity: 'AppSetting',
        entityId: SETTING_KEYS.WARRANTY_DEFAULT_STATUS,
        message: 'Updated workshop warranty terms and defaults',
      }),
    }
  )
}
