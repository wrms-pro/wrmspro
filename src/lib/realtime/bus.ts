import { withTenant } from '@/lib/tenant-db'
import { notificationBus } from '@/lib/notification-bus'

export interface ActivityEvent {
  channel: string
  event: string
  payload: Record<string, unknown>
  createdAt: string
}

/**
 * Publishes an activity event both in-process to connected WebSockets and to PostgreSQL.
 */
export async function publishRealtimeActivity(
  organizationId: string,
  channel: string,
  event: string,
  payload: Record<string, unknown>
) {
  // 1. Emit locally on in-memory bus for current instance WebSockets
  try {
    notificationBus.emit({
      type: event,
      orgId: organizationId,
      channel,
      ...payload,
    } as any)
  } catch {
    // Ignore in-memory emitter errors
  }

  // 2. Persist to PostgreSQL under tenant scope for cross-instance propagation
  return withTenant(organizationId, async (tx) => {
    return tx.realtimeActivity.create({
      data: {
        organizationId,
        channel,
        event,
        payload: payload as any,
      },
    })
  })
}

/**
 * Reads recent activities on a channel after a given timestamp.
 */
export async function getRecentActivities(
  organizationId: string,
  channel: string,
  afterDate?: Date
) {
  return withTenant(organizationId, async (tx) => {
    return tx.realtimeActivity.findMany({
      where: {
        organizationId,
        channel,
        ...(afterDate ? { createdAt: { gt: afterDate } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
  })
}
