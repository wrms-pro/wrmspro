'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'

export async function getNotifications() {
  return withAuth(
    async ({ organizationId, role }) =>
      withTenant(organizationId, async (tx) => {
        const isAdminOrOwner = role === 'owner' || role === 'admin' || role === 'super_admin'
        if (!isAdminOrOwner) return { notifications: [], unreadCount: 0 }

        const [notifications, unreadCount] = await Promise.all([
          tx.notification.findMany({
            where: { organizationId },
            orderBy: { createdAt: 'desc' },
            take: 50,
          }),
          tx.notification.count({
            where: { organizationId, read: false },
          }),
        ])

        return { notifications, unreadCount }
      }),
    { skipSubscriptionCheck: true }
  )
}

export async function markNotificationRead(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        await tx.notification.updateMany({
          where: { id, organizationId },
          data: { read: true },
        })
        return { success: true }
      }),
    { skipSubscriptionCheck: true }
  )
}

export async function markAllNotificationsRead() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        await tx.notification.updateMany({
          where: { organizationId, read: false },
          data: { read: true },
        })
        return { success: true }
      }),
    { skipSubscriptionCheck: true }
  )
}

export async function deleteNotification(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        await tx.notification.deleteMany({
          where: { id, organizationId },
        })
        return { success: true }
      }),
    { skipSubscriptionCheck: true }
  )
}
