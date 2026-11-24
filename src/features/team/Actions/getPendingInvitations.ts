'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'

export async function getPendingInvitations() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const invitations = await tx.teamInvitation.findMany({
          where: {
            organizationId,
            status: 'pending',
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            email: true,
            role: true,
            roleId: true,
            token: true,
            createdAt: true,
            expiresAt: true,
            customRole: {
              select: { name: true },
            },
          },
        })

        return invitations
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}
