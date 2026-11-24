'use server'

import { logAudit } from '@/lib/audit'
import { db } from '@/lib/db'
import { deleteUserOrganizations } from '@/lib/delete-user-data'
import { demoGuard } from '@/lib/demo'
import { withAuth } from '@/lib/with-auth'

export async function deleteAccount() {
  return withAuth(
    async ({ userId }) => {
      demoGuard()
      // Get user email to clean up invitations
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { email: true },
      })

      // Handle all org cleanup (delete empty orgs, reassign data in shared orgs)
      const cleanup = await deleteUserOrganizations(userId)

      // Delete the user — cascades sessions, accounts, 2FA
      await db.user.delete({
        where: { id: userId },
      })

      // Clean up invitations for this email
      if (user?.email) {
        await db.teamInvitation.deleteMany({
          where: { email: user.email },
        })
      }

      // Written here rather than through withAuth's audit option, which logs
      // after the response: AuditLog.userId is a foreign key and the user is
      // gone by then, so the insert would violate it and be swallowed. No actor
      // for the same reason -- the actor is the account that no longer exists --
      // with who it was, and what went with them, in metadata.
      await logAudit(
        { userId: '', organizationId: '' },
        {
          action: 'account.delete',
          entity: 'User',
          entityId: userId,
          message: `Account ${user?.email ?? userId} deleted itself`,
          metadata: {
            userId,
            email: user?.email ?? null,
            organizationsDeleted: cleanup.deleted,
            organizationsReassigned: cleanup.reassigned,
          },
        }
      )

      return { deleted: true }
    },
    { skipSubscriptionCheck: true }
  )
}
