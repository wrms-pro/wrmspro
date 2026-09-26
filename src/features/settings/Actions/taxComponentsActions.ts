'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { AppError } from '@/lib/errors'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import {
  combinedRate,
  MAX_TAX_COMPONENTS,
  serialiseTaxComponents,
  validateTaxComponents,
} from '@/lib/tax-components'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import { SETTING_KEYS } from '../Schema/settingsSchema'

const componentsInput = z.object({
  components: z
    .array(
      z.object({
        name: z.string(),
        rate: z.number(),
        registrationNumber: z.string().optional(),
      })
    )
    .max(MAX_TAX_COMPONENTS),
})

/**
 * Save the workshop's named taxes.
 *
 * With any components, the default tax rate becomes their combined rate in the
 * same transaction, so new documents take it and every existing calculation --
 * which only ever reads one rate -- is unchanged. With none, the components
 * setting is cleared and the default rate is left as the owner last set it.
 * Existing documents keep the rate they were issued with either way.
 */
export async function saveTaxComponents(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const { components } = componentsInput.parse(input)
      const problem = validateTaxComponents(components)
      if (problem) throw new AppError('VALIDATION_ERROR', problem)

      const combined = combinedRate(components)
      await withTenant(organizationId, async (tx) => {
        if (components.length === 0) {
          await tx.appSetting.deleteMany({
            where: { organizationId, key: SETTING_KEYS.TAX_COMPONENTS },
          })
          return
        }
        for (const [key, value] of [
          [SETTING_KEYS.TAX_COMPONENTS, serialiseTaxComponents(components)],
          [SETTING_KEYS.DEFAULT_TAX_RATE, String(combined)],
        ] as const) {
          await tx.appSetting.upsert({
            where: { organizationId_key: { organizationId, key } },
            update: { value },
            create: { organizationId, userId, key, value },
          })
        }
      })
      revalidatePath('/settings/tax')
      return { count: components.length, combinedRate: combined }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'settings.updateTaxComponents',
        entity: 'Setting',
        message:
          result.count === 0
            ? 'Removed the tax breakdown'
            : `Set ${result.count} tax${result.count === 1 ? '' : 'es'}, combined rate ${result.combinedRate}%`,
      }),
    }
  )
}
