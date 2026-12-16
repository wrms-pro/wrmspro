/**
 * Ported from TorqVoice (Elastic License 2.0, Copyright Origo One / TorqVoice contributors)
 * and adapted for WRMS Pro seat limits. See docs/legal/third-party-software.md.
 */
import { db } from '@/lib/db'
import { getFeatures } from '@/lib/features'

export interface MemberSeats {
  used: number
  limit: number
  full: boolean
}

export function seatsFrom(used: number, limit: number): MemberSeats {
  return { used, limit, full: used >= limit }
}

/**
 * Counts active members against the organization's plan seat limit so the Team
 * settings UI and server invite guards stay aligned.
 */
export async function memberSeats(organizationId: string): Promise<MemberSeats> {
  const [features, used] = await Promise.all([
    getFeatures(organizationId),
    db.organizationMember.count({ where: { organizationId } }),
  ])
  return seatsFrom(used, features.maxUsers)
}
