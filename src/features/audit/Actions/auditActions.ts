'use server'

import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'

/**
 * Reading the audit trail requires settings access.
 *
 * The sidebar has always listed the audit log under `subject: 'settings'`
 * and hides it from anyone without that. The server did not check, so the
 * restriction was a rendering decision: a member could call these actions
 * directly and read every recorded action in the organisation, with the IP
 * address and user agent attached to each -- including failed logins and
 * permission denials by their colleagues.
 *
 * This is not a new policy. It makes the server agree with what the product
 * already said, using a permission the role editor already offers.
 */
const REQUIRES_SETTINGS_READ = [
  { action: PermissionAction.READ, subject: PermissionSubject.SETTINGS },
]

export async function getRecentAuditLogs(limit = 10) {
  return withAuth(
    async ({ organizationId }) => {
      return withTenant(organizationId, async (tx) => {
        const logs = await tx.auditLog.findMany({
          where: { organizationId },
          include: { user: { select: { id: true, name: true, email: true } } },
          orderBy: { timestamp: 'desc' },
          take: limit,
        })
        return logs
      })
    },
    { requiredPermissions: REQUIRES_SETTINGS_READ }
  )
}

export async function getAuditLogsPaginated(params: {
  page?: number
  pageSize?: number
  search?: string
  action?: string
  entity?: string
  userId?: string
}) {
  return withAuth(
    async ({ organizationId }) => {
      return withTenant(organizationId, async (tx) => {
        const page = params.page || 1
        const pageSize = params.pageSize || 25
        const skip = (page - 1) * pageSize

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const where: any = { organizationId }

        if (params.search) {
          where.OR = [
            { action: { contains: params.search, mode: 'insensitive' } },
            { entity: { contains: params.search, mode: 'insensitive' } },
            { message: { contains: params.search, mode: 'insensitive' } },
            { entityId: { contains: params.search, mode: 'insensitive' } },
            { user: { name: { contains: params.search, mode: 'insensitive' } } },
            { user: { email: { contains: params.search, mode: 'insensitive' } } },
          ]
        }

        if (params.action && params.action !== 'all') {
          where.action = params.action
        }

        if (params.entity && params.entity !== 'all') {
          where.entity = params.entity
        }

        if (params.userId && params.userId !== 'all') {
          where.userId = params.userId
        }

        // Sequential, not Promise.all. These used to be two parallel groups, which
        // read as a throughput decision but is not one any more: a transaction is
        // a single connection running a single statement at a time, so the driver
        // serialises them regardless and the only thing the parallel form buys is
        // the impression that it did something.
        const logs = await tx.auditLog.findMany({
          where,
          include: { user: { select: { id: true, name: true, email: true } } },
          orderBy: { timestamp: 'desc' },
          skip,
          take: pageSize,
        })
        const total = await tx.auditLog.count({ where })

        // groupBy, not findMany + distinct. Prisma resolves `distinct` in the
        // query engine, so each of these read every audit row for the organisation
        // into memory to build a dropdown -- on every page view of the log, which
        // is the one table guaranteed to grow forever. GROUP BY runs in Postgres
        // and returns one row per distinct value.
        const actionValues = await tx.auditLog.groupBy({
          by: ['action'],
          where: { organizationId },
          orderBy: { action: 'asc' },
        })
        const entityValues = await tx.auditLog.groupBy({
          by: ['entity'],
          where: { organizationId, entity: { not: null } },
          orderBy: { entity: 'asc' },
        })
        const userIdValues = await tx.auditLog.groupBy({
          by: ['userId'],
          where: { organizationId, userId: { not: null } },
        })

        // One lookup keyed on the ids above, rather than joining a user onto every
        // audit row just to read a handful of distinct names. Bounded by the number
        // of people who have ever acted in this organisation.
        const userIds = userIdValues.map((u) => u.userId).filter((id): id is string => id !== null)
        const users =
          userIds.length > 0
            ? await tx.user.findMany({
                where: { id: { in: userIds } },
                select: { id: true, name: true, email: true },
                orderBy: { name: 'asc' },
              })
            : []

        return {
          logs,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
          filters: {
            actions: actionValues.map((a) => a.action),
            entities: entityValues.map((e) => e.entity).filter(Boolean) as string[],
            users,
          },
        }
      })
    },
    { requiredPermissions: REQUIRES_SETTINGS_READ }
  )
}
