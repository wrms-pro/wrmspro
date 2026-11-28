'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'

export async function getRoles() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const roles = await tx.role.findMany({
          where: { organizationId },
          include: {
            permissions: { select: { action: true, subject: true } },
            _count: { select: { members: true } },
          },
          orderBy: { name: 'asc' },
        })

        // Auto-seed dedicated Blogger role if not present for this organization
        if (!roles.some((r) => r.name.toLowerCase() === 'blogger')) {
          try {
            const bloggerRole = await tx.role.create({
              data: {
                organizationId,
                name: 'Blogger',
                isAdmin: false,
                permissions: {
                  create: [
                    { action: PermissionAction.READ, subject: PermissionSubject.BLOG },
                    { action: PermissionAction.CREATE, subject: PermissionSubject.BLOG },
                    { action: PermissionAction.UPDATE, subject: PermissionSubject.BLOG },
                    { action: PermissionAction.DELETE, subject: PermissionSubject.BLOG },
                    { action: PermissionAction.APPROVE, subject: PermissionSubject.BLOG },
                  ],
                },
              },
              include: {
                permissions: { select: { action: true, subject: true } },
                _count: { select: { members: true } },
              },
            })
            roles.push(bloggerRole)
          } catch {
            // Concurrency or already exists
          }
        }

        return roles.map((r) => ({
          id: r.id,
          name: r.name,
          isAdmin: r.isAdmin,
          permissions: r.permissions,
          memberCount: r._count.members,
        }))
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}
