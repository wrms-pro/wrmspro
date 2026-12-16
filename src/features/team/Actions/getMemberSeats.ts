'use server'

/**
 * Ported from TorqVoice (Elastic License 2.0, Copyright Origo One / TorqVoice contributors).
 * See docs/legal/third-party-software.md.
 */

import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withAuth } from '@/lib/with-auth'
import { memberSeats } from '../Lib/memberSeats'

/** Returns current team member seat usage vs plan capacity for the active organization. */
export async function getMemberSeats() {
  return withAuth(async ({ organizationId }) => memberSeats(organizationId), {
    actionName: 'getMemberSeats',
    readOnly: true,
    requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
  })
}
