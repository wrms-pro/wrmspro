'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { demoGuard } from '@/lib/demo'

export async function deleteRole(roleId: string) {
  return withAuth(
    async ({ organizationId, role, isSuperAdmin }) =>
      withTenant(organizationId, async (tx) => {
        demoGuard()
        if (!isSuperAdmin && role !== 'owner' && role !== 'admin') {
          throw new Error('Only owners and admins can delete roles')
        }

        const existing = await tx.role.findFirst({
          where: { id: roleId, organizationId },
        })
        if (!existing) throw new Error('Role not found')

        // Privilege escalation guard.
        //
        // Role.onDelete is SetNull, so deleting a role nulls roleId on every member
        // who held it -- and a member with no role currently passes every
        // permission check (see UNASSIGNED_MEMBER_ACCESS). Deleting a "Mechanic"
        // role therefore granted every mechanic unrestricted access, silently, with
        // nothing in the audit log to say it had happened.
        //
        // Reassignment has to be deliberate, so the delete is refused while anyone
        // still holds the role rather than quietly widening their access.
        const assignedCount = await tx.organizationMember.count({
          where: { roleId, organizationId },
        })
        if (assignedCount > 0) {
          throw new Error(
            `This role is assigned to ${assignedCount} ${
              assignedCount === 1 ? 'member' : 'members'
            }. Move them to another role before deleting it.`
          )
        }

        await tx.role.delete({ where: { id: roleId } })

        revalidatePath('/settings/team')
        return { deleted: true, roleId, roleName: existing.name }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'role.delete',
        entity: 'Role',
        entityId: result.roleId,
        details: { key: 'role_delete', params: { name: result.roleName } },
        metadata: { roleId: result.roleId, roleName: result.roleName },
      }),
    }
  )
}
