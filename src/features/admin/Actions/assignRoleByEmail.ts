'use server'

import { getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { z } from 'zod'

const assignRoleByEmailSchema = z.object({
  email: z.string().email(),
  role: z.enum(['super_admin', 'admin', 'member']),
})

export async function assignRoleByEmail(input: {
  email: string
  role: 'super_admin' | 'admin' | 'member'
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
    const targetUser = await db.user.findUnique({
      where: { email },
    })

    if (!targetUser) {
      return { success: false, error: `No user found with email ${email}` }
    }

    if (role === 'super_admin') {
      if (!currentUser?.isSuperAdmin) {
        return { success: false, error: 'Only a Super Admin can promote a user to Super Admin' }
      }
      await db.user.update({
        where: { id: targetUser.id },
        data: { isSuperAdmin: true },
      })
      return { success: true, message: `User ${email} has been promoted to Super Admin` }
    }

    // Role is admin or member
    const orgId = member?.organizationId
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

    return { success: true, message: `User ${email} assigned role "${role}"` }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to assign role'
    return { success: false, error: message }
  }
}
