'use server'

import { db } from '@/lib/db'
import { adminSearchSchema } from '../Schema/adminSchema'
import { getCachedSession } from '@/lib/cached-session'

export async function getUsers(input?: {
  search?: string
  page?: number
  pageSize?: number
  sortBy?: string
  sortOrder?: string
}) {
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
    include: { customRole: true },
  })
  const isOrgAdmin =
    member?.role === 'owner' || member?.role === 'admin' || member?.customRole?.isAdmin === true

  if (!currentUser?.isSuperAdmin && !isOrgAdmin) {
    return { success: false, error: 'Forbidden' }
  }

  const { search, page, pageSize, sortBy, sortOrder } = adminSearchSchema.parse(input ?? {})

  // Org admins only see users in their organization
  const orgMemberFilter =
    !currentUser?.isSuperAdmin && member?.organizationId
      ? { organizationMembers: { some: { organizationId: member.organizationId } } }
      : {}

  const where = {
    ...orgMemberFilter,
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  }

  // For sortable nullable date columns, place nulls last in desc order so users
  // who have actually signed in are surfaced before never-signed-in accounts.
  const orderBy =
    sortBy === 'lastSeen'
      ? { lastSeen: { sort: sortOrder, nulls: 'last' as const } }
      : { [sortBy]: sortOrder }

  const [users, total] = await Promise.all([
    db.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        isSuperAdmin: true,
        createdAt: true,
        lastSeen: true,
        emailVerified: true,
      },
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.user.count({ where }),
  ])

  const userIds = users.map((u) => u.id)
  const membershipCounts = await db.organizationMember.groupBy({
    by: ['userId'],
    where: { userId: { in: userIds } },
    _count: true,
  })

  const countMap = new Map(membershipCounts.map((m) => [m.userId, m._count]))

  return {
    success: true,
    data: {
      users: users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        isSuperAdmin: u.isSuperAdmin,
        createdAt: u.createdAt.toISOString(),
        lastSeen: u.lastSeen?.toISOString() ?? null,
        emailVerified: u.emailVerified,
        organizationCount: countMap.get(u.id) ?? 0,
      })),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    },
  }
}
