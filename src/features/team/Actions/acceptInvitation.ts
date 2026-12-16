'use server'

import { db } from '@/lib/db'
import { getCachedSession } from '@/lib/cached-session'
import { acceptInvitationSchema } from '../Schema/teamSchema'
import { isDemoMode } from '@/lib/demo'
import { logger } from '@/lib/logger'
import { setActiveOrgCookie } from '@/lib/active-org-cookie'
import { getFeatures } from '@/lib/features'
import { withTenant } from '@/lib/tenant-db'

const log = logger.child({ component: 'team' })

export async function acceptInvitation(input: unknown) {
  if (isDemoMode) {
    return { success: false, error: 'This action is disabled on the demo.' }
  }
  try {
    const data = acceptInvitationSchema.parse(input)

    const session = await getCachedSession()
    if (!session?.user?.id) {
      return { success: false, error: 'You must be signed in to accept an invitation' }
    }

    const invitation = await db.teamInvitation.findUnique({
      where: { token: data.token },
    })

    if (!invitation) {
      return { success: false, error: 'Invitation not found' }
    }

    if (invitation.status !== 'pending') {
      return { success: false, error: 'This invitation is no longer valid' }
    }

    if (invitation.expiresAt < new Date()) {
      return { success: false, error: 'This invitation has expired' }
    }

    // Email addresses are case-insensitive: an invitation typed "Sam@Shop.com"
    // belongs to the account registered as "sam@shop.com".
    if (invitation.email.trim().toLowerCase() !== session.user.email.trim().toLowerCase()) {
      return { success: false, error: 'This invitation was sent to a different email address' }
    }

    // Check if already a member
    const existingMembership = await db.organizationMember.findFirst({
      where: { userId: session.user.id, organizationId: invitation.organizationId },
    })
    if (existingMembership) {
      // Mark invitation as accepted even if already a member
      await db.teamInvitation.update({
        where: { id: invitation.id },
        data: { status: 'accepted' },
      })
      return { success: true, data: { accepted: true } }
    }

    // The user limit is checked when the invitation is sent, but a workshop
    // can move to a smaller plan while invitations are outstanding. Accepting
    // one then would take the team past the seats it pays for.
    const [features, memberCount] = await Promise.all([
      getFeatures(invitation.organizationId),
      db.organizationMember.count({ where: { organizationId: invitation.organizationId } }),
    ])
    if (memberCount >= features.maxUsers) {
      return {
        success: false,
        error:
          'This workshop has reached its user limit. Ask the owner to add a seat, then accept again.',
      }
    }

    // Create membership, mark invitation as accepted, verify email, and link board technician if invited from board
    await db.$transaction([
      db.organizationMember.create({
        data: {
          userId: session.user.id,
          organizationId: invitation.organizationId,
          role: invitation.role,
          roleId: invitation.roleId,
        },
      }),
      db.teamInvitation.update({
        where: { id: invitation.id },
        data: { status: 'accepted' },
      }),
      db.user.update({
        where: { id: session.user.id },
        data: { emailVerified: true },
      }),
    ])

    if (invitation.technicianId) {
      await withTenant(invitation.organizationId, (tx) =>
        tx.technician.updateMany({
          where: {
            id: invitation.technicianId!,
            organizationId: invitation.organizationId,
            userId: null,
          },
          data: { userId: session.user.id },
        })
      )
    }

    await setActiveOrgCookie(invitation.organizationId)

    return { success: true, data: { accepted: true } }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'An unexpected error occurred'
    log.error('Could not accept invitation', { reason: message })
    return { success: false, error: message }
  }
}
