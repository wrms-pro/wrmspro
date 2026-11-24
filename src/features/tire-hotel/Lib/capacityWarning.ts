import 'server-only'

import { notify } from '@/lib/notify'
import { withTenant } from '@/lib/tenant-db'
import { getTireHotelSettings } from './tireHotelSettings'

/**
 * Settings -> Tire hotel -> "Warn at % full".
 *
 * The setting was stored and never read, so no warning ever came. This is the
 * warning: an in-app notification when putting tires on a shelf takes the
 * hotel across the threshold. Only the crossing alerts -- a hotel that stays
 * above it does not notify again on every set, and one that empties below it
 * and fills again does.
 */

/** Whether adding `added` tires crossed the threshold, as a pure rule. */
export function crossedThreshold(
  storedAfter: number,
  added: number,
  capacity: number,
  warnPercent: number
): boolean {
  if (capacity <= 0 || added <= 0 || warnPercent <= 0) return false
  const limit = (capacity * warnPercent) / 100
  return storedAfter >= limit && storedAfter - added < limit
}

/** Call after tires have been put on a shelf, outside the write's transaction. */
export async function warnIfTireHotelNearlyFull(
  organizationId: string,
  added: number
): Promise<void> {
  try {
    const settings = await getTireHotelSettings(organizationId)
    const { capacity, stored } = await withTenant(organizationId, async (tx) => {
      const [locations, sets] = await Promise.all([
        tx.tireLocation.aggregate({
          where: { organizationId, isArchived: false },
          _sum: { capacity: true },
        }),
        tx.tireSet.aggregate({
          where: { organizationId, locationId: { not: null } },
          _sum: { quantity: true },
        }),
      ])
      return { capacity: locations._sum.capacity ?? 0, stored: sets._sum.quantity ?? 0 }
    })
    if (!crossedThreshold(stored, added, capacity, settings.capacityWarnPercent)) return

    await notify({
      organizationId,
      type: 'tire_hotel_capacity',
      title: 'Tire hotel nearly full',
      message: `${stored} of ${capacity} tire places are in use (${Math.round((stored / capacity) * 100)}%).`,
      entityType: 'TireHotel',
      entityId: organizationId,
      entityUrl: '/tire-hotel/storage',
    })
  } catch {
    // A warning that cannot be computed must not fail the check-in it follows.
  }
}
