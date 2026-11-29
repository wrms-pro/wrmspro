'use server'

import { getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { z } from 'zod'

const assignRoleByEmailSchema = z.object({
  email: z.string().email(),
  role: z.enum(['super_admin', 'admin', 'blogger', 'member']),
})

export async function assignRoleByEmail(input: {
  email: string
  role: 'super_admin' | 'admin' | 'blogger' | 'member'
}) {
  try {
    const session = await getCachedSession()
    if (!session?.user?.id) {
      return { success: false, error: 'Unauthorized' }
    }

    const currentUser = await db.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, isSuperAdmin: true },
    })

    const member = await db.organizationMember.findFirst({
      where: { userId: session.user.id },
    })
    const isOwnerOrAdmin = member?.role === 'owner' || member?.role === 'admin'

    if (!currentUser?.isSuperAdmin && !isOwnerOrAdmin) {
      return { success: false, error: 'Forbidden: Owner or Super Admin required' }
    }

    const { email, role } = assignRoleByEmailSchema.parse(input)
    const normalizedEmail = email.toLowerCase().trim()

    let targetUser = await db.user.findUnique({
      where: { email: normalizedEmail },
    })

    // If user does not exist yet, create user record to support the invite flow
    if (!targetUser) {
      targetUser = await db.user.create({
        data: {
          email: normalizedEmail,
          name: normalizedEmail.split('@')[0],
          emailVerified: false,
        },
      })
    }

    const orgId = member?.organizationId

    if (role === 'super_admin') {
      if (!currentUser?.isSuperAdmin) {
        return { success: false, error: 'Only a Super Admin can promote a user to Super Admin' }
      }
      await db.user.update({
        where: { id: targetUser.id },
        data: { isSuperAdmin: true },
      })
      if (orgId) {
        await db.organizationMember.upsert({
          where: {
            userId_organizationId: {
              userId: targetUser.id,
              organizationId: orgId,
            },
          },
          update: { role: 'admin', roleId: null },
          create: {
            userId: targetUser.id,
            organizationId: orgId,
            role: 'admin',
          },
        })
      }
      return { success: true, message: `User ${normalizedEmail} has been promoted to Super Admin` }
    }

    if (role === 'blogger') {
      if (!orgId) {
        return {
          success: false,
          error: 'An active organization is required to assign Blogger role',
        }
      }

      const bloggerRole = await withTenant(orgId, async (tx) => {
        let role = await tx.role.findFirst({
          where: { organizationId: orgId, name: 'Blogger' },
        })

        if (!role) {
          role = await tx.role.create({
            data: {
              organizationId: orgId,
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
          })
        }
        return role
      })

      await db.organizationMember.upsert({
        where: {
          userId_organizationId: {
            userId: targetUser.id,
            organizationId: orgId,
          },
        },
        update: { role: 'member', roleId: bloggerRole.id },
        create: {
          userId: targetUser.id,
          organizationId: orgId,
          role: 'member',
          roleId: bloggerRole.id,
        },
      })

      return {
        success: true,
        message: `User ${normalizedEmail} assigned dedicated Blogger role (strictly isolated to Blog module)`,
      }
    }

    // Role is admin or member
    if (orgId) {
      await db.organizationMember.upsert({
        where: {
          userId_organizationId: {
            userId: targetUser.id,
            organizationId: orgId,
          },
        },
        update: { role, roleId: null },
        create: {
          userId: targetUser.id,
          organizationId: orgId,
          role,
        },
      })
    }

    return { success: true, message: `User ${normalizedEmail} assigned role "${role}"` }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to assign role'
    return { success: false, error: message }
  }
}
