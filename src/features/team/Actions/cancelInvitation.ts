'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { cancelInvitationSchema } from '../Schema/teamSchema'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'

export async function cancelInvitation(input: unknown) {
  return withAuth(
    async ({ userId, organizationId, isAdmin }) =>
      withTenant(organizationId, async (tx) => {
        const data = cancelInvitationSchema.parse(input)

        // Verify caller belongs to an organization
        const membership = await tx.organizationMember.findFirst({
          where: { userId, organizationId },
        })
        if (!membership) throw new Error("You don't belong to an organization")
        if (!isAdmin) throw new Error('Only owners and admins can cancel invitations')

        const invitation = await tx.teamInvitation.findFirst({
          where: { id: data.invitationId, organizationId, status: 'pending' },
        })
        if (!invitation) throw new Error('Invitation not found')

        await tx.teamInvitation.update({
          where: { id: data.invitationId },
          data: { status: 'cancelled' },
        })

        revalidatePath('/settings/team')
        return { cancelled: true, invitationId: data.invitationId, email: invitation.email }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'team.cancelInvitation',
        entity: 'TeamInvitation',
        entityId: result.invitationId,
        details: { key: 'team_cancelInvitation', params: { email: result.email } },
        metadata: { invitationId: result.invitationId, email: result.email },
      }),
    }
  )
}
