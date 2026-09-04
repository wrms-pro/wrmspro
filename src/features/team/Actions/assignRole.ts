'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { assignRoleSchema } from '../Schema/teamSchema'
import { revalidatePath } from 'next/cache'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'

export async function assignRole(input: unknown) {
  return withAuth(
    async ({ organizationId, isAdmin }) =>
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
