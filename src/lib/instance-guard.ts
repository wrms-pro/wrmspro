import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'
import { isSchemaDriftError } from '@/lib/schema-safe-select'

const log = logger.child({ component: 'single-instance-guard' })

export const INSTANCE_HEARTBEAT_TTL_MS = 120_000

const CURRENT_INSTANCE_ID = `wrms-${process.pid}-${randomUUID().slice(0, 8)}`
const STARTED_AT = new Date()

export type InstanceGuardStatus = {
  ok: boolean
  instanceId: string
  activeCount: number
  warning?: string
  checkedAt: string
}

let lastStatus: InstanceGuardStatus = {
  ok: true,
  instanceId: CURRENT_INSTANCE_ID,
  activeCount: 1,
  checkedAt: STARTED_AT.toISOString(),
}

export function getCurrentInstanceId(): string {
  return CURRENT_INSTANCE_ID
}

export function getInstanceGuardStatus(): InstanceGuardStatus {
  return lastStatus
}

/**
 * Registers this process's live heartbeat row and checks whether any other
 * unexpired application instance is concurrently active in the database.
 *
 * WRMS Pro relies on single-instance in-process state for local uploads and
 * SSE realtime fanout (see docs/operations/known-limits.md). If Amplify or an
 * operator scales replicas > 1, we log CRITICAL and expose the flag on /api/health.
 */
export async function checkSingleInstanceHeartbeat(options?: {
  instanceId?: string
  ttlMs?: number
  now?: Date
}): Promise<InstanceGuardStatus> {
  const instanceId = options?.instanceId ?? CURRENT_INSTANCE_ID
  const ttlMs = options?.ttlMs ?? INSTANCE_HEARTBEAT_TTL_MS
  const now = options?.now ?? new Date()
  const expiresAt = new Date(now.getTime() + ttlMs)

  try {
    await db.instanceHeartbeat.upsert({
      where: { instanceId },
      update: {
        pid: process.pid,
        hostname: hostname(),
        lastSeenAt: now,
        expiresAt,
      },
      create: {
        instanceId,
        pid: process.pid,
        hostname: hostname(),
        startedAt: STARTED_AT,
        lastSeenAt: now,
        expiresAt,
      },
    })

    const active = await db.instanceHeartbeat.findMany({
      where: { expiresAt: { gt: now } },
      take: 50,
      select: {
        instanceId: true,
        hostname: true,
        pid: true,
        lastSeenAt: true,
      },
    })

    const others = active.filter((row) => row.instanceId !== instanceId)
    const activeCount = Math.max(1, active.length)

    if (others.length > 0) {
      const warning =
        'CRITICAL: Multiple active WRMS Pro instances detected; single-instance guarantees violated.'
      log.error(warning, {
        level: 'CRITICAL',
        code: 'SINGLE_INSTANCE_VIOLATION',
        instanceId,
        activeCount,
        otherInstances: others.map((o) => ({
          instanceId: o.instanceId,
          hostname: o.hostname,
          pid: o.pid,
        })),
      })
      lastStatus = {
        ok: false,
        instanceId,
        activeCount,
        warning,
        checkedAt: now.toISOString(),
      }
      return lastStatus
    }

    lastStatus = {
      ok: true,
      instanceId,
      activeCount,
      checkedAt: now.toISOString(),
    }
    return lastStatus
  } catch (err) {
    if (!isSchemaDriftError(err)) {
      log.warn('Instance heartbeat check could not complete', {
        err: err instanceof Error ? err.message : String(err),
      })
    }
    lastStatus = {
      ok: true,
      instanceId,
      activeCount: 1,
      checkedAt: now.toISOString(),
    }
    return lastStatus
  }
}
