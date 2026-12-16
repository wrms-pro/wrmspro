/**
 * Per-organisation integration connection store, link index, and cursor-paged logs.
 * Adapted from TorqVoice (Elastic License 2.0) for WRMS Pro with strict RLS `withTenant`.
 */

import { logger } from '@/lib/logger'
import { withTenant } from '@/lib/tenant-db'
import type { ConnectionStatus, LogLevel } from './platformTypes'
import { openCredentials, sealCredentials } from './vault'

const log = logger.child({ component: 'integrations-connections' })

export interface ConnectionLogEntry {
  id: string
  level: string
  message: string
  details: Record<string, unknown> | null
  jobId: string | null
  createdAt: string
}

export interface ConnectionLogsPage {
  items: ConnectionLogEntry[]
  nextCursor: string | null
}

/**
 * Ensures an `IntegrationConnection` record exists for `(organizationId, connectorId)`
 * and returns its id.
 */
export async function ensureConnectionRow(input: {
  organizationId: string
  connectorId: string
  createdById: string
  label?: string
  status?: ConnectionStatus
}): Promise<string | null> {
  return withTenant(input.organizationId, async (tx) => {
    if (!tx?.integrationConnection) return null
    const existing = await tx.integrationConnection.findFirst({
      where: { organizationId: input.organizationId, connectorId: input.connectorId },
      select: { id: true },
    })
    if (existing) return existing.id

    const created = await tx.integrationConnection.create({
      data: {
        organizationId: input.organizationId,
        connectorId: input.connectorId,
        createdById: input.createdById,
        label: input.label ?? null,
        status: input.status ?? 'pending',
      },
      select: { id: true },
    })
    return created.id
  })
}

export async function saveSealedConnection(input: {
  organizationId: string
  connectorId: string
  createdById: string
  credentials: Record<string, unknown>
  settings?: Record<string, unknown>
  status?: ConnectionStatus
  externalAccountId?: string | null
  externalAccountName?: string | null
  scopes?: string | null
}): Promise<string> {
  const sealed = sealCredentials(input.credentials)
  return withTenant(input.organizationId, async (tx) => {
    const existing = await tx.integrationConnection.findFirst({
      where: { organizationId: input.organizationId, connectorId: input.connectorId },
      select: { id: true, credentials: true },
    })
    const mergedCreds = {
      ...openCredentials(existing?.credentials),
      ...input.credentials,
    }
    const finalSealed = Object.keys(mergedCreds).length > 0 ? sealCredentials(mergedCreds) : sealed

    if (existing) {
      await tx.integrationConnection.update({
        where: { id: existing.id },
        data: {
          credentials: finalSealed,
          ...(input.settings !== undefined && {
            settings: JSON.parse(JSON.stringify(input.settings)) as object,
          }),
          status: input.status ?? 'active',
          oauthState: null,
          lastError: null,
          lastHealthAt: new Date(),
          ...(input.externalAccountId !== undefined && {
            externalAccountId: input.externalAccountId,
          }),
          ...(input.externalAccountName !== undefined && {
            externalAccountName: input.externalAccountName,
          }),
          ...(input.scopes !== undefined && { scopes: input.scopes }),
        },
      })
      return existing.id
    }

    const created = await tx.integrationConnection.create({
      data: {
        organizationId: input.organizationId,
        connectorId: input.connectorId,
        createdById: input.createdById,
        credentials: finalSealed,
        settings: input.settings ? (JSON.parse(JSON.stringify(input.settings)) as object) : {},
        status: input.status ?? 'active',
        lastHealthAt: new Date(),
        externalAccountId: input.externalAccountId ?? null,
        externalAccountName: input.externalAccountName ?? null,
        scopes: input.scopes ?? null,
      },
      select: { id: true },
    })
    return created.id
  })
}

export async function disconnectVaultConnection(
  organizationId: string,
  connectorId: string
): Promise<void> {
  await withTenant(organizationId, async (tx) => {
    if (!tx?.integrationConnection) return
    const conn = await tx.integrationConnection.findFirst({
      where: { organizationId, connectorId },
      select: { id: true },
    })
    if (!conn) return
    await tx.integrationConnection.update({
      where: { id: conn.id },
      data: {
        status: 'disconnected',
        credentials: null,
        oauthState: null,
        lastError: null,
      },
    })
    await tx.integrationLog?.create({
      data: {
        connectionId: conn.id,
        level: 'info',
        message: `Disconnected ${connectorId}`,
      },
    })
  })
}

export async function writeConnectionLog(input: {
  organizationId: string
  connectorId?: string
  connectionId?: string
  level: LogLevel
  message: string
  details?: Record<string, unknown>
  jobId?: string | null
}): Promise<void> {
  try {
    await withTenant(input.organizationId, async (tx) => {
      let connectionId = input.connectionId
      if (!connectionId && input.connectorId) {
        const conn = await tx.integrationConnection.findFirst({
          where: { organizationId: input.organizationId, connectorId: input.connectorId },
          select: { id: true },
        })
        connectionId = conn?.id
      }
      if (!connectionId) return

      await tx.integrationLog.create({
        data: {
          connectionId,
          jobId: input.jobId ?? null,
          level: input.level,
          message: input.message.slice(0, 500),
          details: input.details
            ? (JSON.parse(JSON.stringify(input.details)) as object)
            : undefined,
        },
      })
    })
  } catch (err) {
    log.warn('Failed to write integration log entry', {
      reason: err instanceof Error ? err.message : String(err),
    })
  }
}

export async function setConnectionStatus(
  organizationId: string,
  connectionId: string,
  status: ConnectionStatus,
  lastError: string | null = null
): Promise<void> {
  await withTenant(organizationId, (tx) =>
    tx.integrationConnection.updateMany({
      where: { id: connectionId, organizationId },
      data: { status, lastError },
    })
  )
}

/**
 * Reads per-connection activity logs with keyset cursor pagination (never offsets).
 */
export async function listConnectionLogsCursor(
  organizationId: string,
  connectorId: string,
  options: { cursor?: string | null; limit?: number } = {}
): Promise<ConnectionLogsPage> {
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100)
  return withTenant(organizationId, async (tx) => {
    const conn = await tx.integrationConnection.findFirst({
      where: { organizationId, connectorId },
      select: { id: true },
    })
    if (!conn) return { items: [], nextCursor: null }

    const rows = await tx.integrationLog.findMany({
      where: { connectionId: conn.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        level: true,
        message: true,
        details: true,
        jobId: true,
        createdAt: true,
      },
    })

    const hasMore = rows.length > limit
    const slice = hasMore ? rows.slice(0, limit) : rows
    return {
      items: slice.map((r) => ({
        id: r.id,
        level: r.level,
        message: r.message,
        details: (r.details as Record<string, unknown> | null) ?? null,
        jobId: r.jobId,
        createdAt: r.createdAt.toISOString(),
      })),
      nextCursor: hasMore ? slice[slice.length - 1].id : null,
    }
  })
}

export async function pruneExpiredIntegrationLogs(retentionDays = 30): Promise<number> {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000)
  const orgs = await withTenantOrgList()
  let deleted = 0
  for (const orgId of orgs) {
    const r = await withTenant(orgId, (tx) =>
      tx.integrationLog.deleteMany({
        where: {
          createdAt: { lt: cutoff },
          connection: { organizationId: orgId },
        },
      })
    )
    deleted += r.count
  }
  return deleted
}

async function withTenantOrgList(): Promise<string[]> {
  const { db } = await import('@/lib/db')
  const rows = await db.organization.findMany({
    take: 1000,
    select: { id: true },
  })
  return rows.map((r) => r.id)
}
