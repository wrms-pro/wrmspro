import 'server-only'

import { getFeatures } from '@/lib/features'
import { withTenant } from '@/lib/tenant-db'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'

/**
 * Whether a workshop is taking customer-facing requests at all.
 *
 * Two conditions, both required: the workshop switched its portal on, and its
 * plan includes the portal. The portal pages and sign-in routes already
 * checked the first; the public booking page and action checked neither, so a
 * booking could be posted to any workshop whose id was known -- including one
 * that had switched its portal off.
 */
export async function isPortalOpen(organizationId: string): Promise<boolean> {
  const [enabled, features] = await Promise.all([
    withTenant(organizationId, (tx) =>
      tx.appSetting.findFirst({
        where: { organizationId, key: SETTING_KEYS.PORTAL_ENABLED },
        select: { value: true },
      })
    ),
    getFeatures(organizationId),
  ])
  return enabled?.value === 'true' && features.customerPortal
}
