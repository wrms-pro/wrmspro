'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { assignRoleSchema } from '../Schema/teamSchema'
import { revalidatePath } from 'next/cache'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'

export async function assignRole(input: unknown) {
  return withAuth(
    async ({ organizationId, isAdmin, role }) =>
      withTenant(organizationId, async (tx) => {
        if (!isAdmin) {
          throw new Error('Only owners and admins can assign roles')
        }
        const data = assignRoleSchema.parse(input)

        const member = await tx.organizationMember.findFirst({
          where: { id: data.memberId, organizationId },
        })
        if (!member) throw new Error('Member not found')
        if (member.role === 'owner') throw new Error('Cannot assign a role to the owner')

        // Changing a member's built-in tier -- member to admin, or back -- is
        // the owner's decision; updateMemberRole enforces exactly that. This
        // action accepted the same field from any admin, including a custom
        // role marked admin, which made it the way around that rule. The team
        // page always sends the tier alongside a custom role, so only a tier
        // that actually changes is the owner's to make.
        const tierChanges = !!data.role && data.role !== member.role
        if (tierChanges && role !== 'owner' && role !== 'super_admin') {
          throw new Error("Only the owner can change a member's role")
        }

        if (data.roleId) {
          const roleExists = await tx.role.findFirst({
            where: { id: data.roleId, organizationId },
          })
          if (!roleExists) throw new Error('Role not found')
        }

        await tx.organizationMember.update({
          where: { id: data.memberId },
          data: {
            ...(data.role && { role: data.role }),
            roleId: data.roleId,
          },
        })

        revalidatePath('/settings/team')
        return { assigned: true }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}
