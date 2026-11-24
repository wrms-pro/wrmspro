'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { SETTING_KEYS } from '../Schema/settingsSchema'

const input = z.object({
  timezone: z
    .string()
    .max(64)
    .refine(
      (zone) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: zone })
          return true
        } catch {
          return false
        }
      },
      { message: 'Unknown time zone' }
    ),
})

/**
 * Give a workshop that has no time zone the one its staff are sitting in.
 *
 * Every date the server renders is shifted into the workshop's zone; with
 * none set it uses the server's, which on the cloud is UTC. A workshop in
 * Sydney then saw its jobs dated ten hours off until somebody found the
 * setting, and because the browser disagreed with the server about every
 * timestamp, each date cell needed a hydration warning suppressed.
 *
 * New workshops send their zone from the onboarding wizard. Existing ones
 * get it from here: the authenticated shell calls this once when it sees no
 * zone, with the browser's. Any member may do it -- the zone is the
 * workshop's physical location, which every member shares -- and it is
 * written only if still unset, so two tabs racing cannot overwrite a choice
 * an admin has meanwhile made in settings.
 */
export async function adoptBrowserTimezone(raw: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const { timezone } = input.parse(raw)

      const adopted = await withTenant(organizationId, async (tx) => {
        const existing = await tx.appSetting.findUnique({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.TIMEZONE } },
          select: { value: true },
        })
        if (existing?.value) return false

        // createMany + skipDuplicates: the unique (organizationId, key) index
        // makes the second of two racing writers a no-op rather than an error.
        await tx.appSetting.createMany({
          data: [{ organizationId, userId, key: SETTING_KEYS.TIMEZONE, value: timezone }],
          skipDuplicates: true,
        })
        return true
      })

      if (adopted) revalidatePath('/', 'layout')
      return { adopted }
    },
    { skipSubscriptionCheck: true }
  )
}
