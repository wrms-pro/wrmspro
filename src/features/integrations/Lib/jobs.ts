/**
 * Integration background job queue with exponential backoff and dead-lettering.
 * Adapted from TorqVoice (Elastic License 2.0) for WRMS Pro.
 */

import { db } from '@/lib/db'
import { logger } from '@/lib/logger'
import { withTenant } from '@/lib/tenant-db'
import { setConnectionStatus, writeConnectionLog } from './connections'
import { createConnectorHttp } from './http'
import { getOAuthSpec } from './oauthPlatform'
import type { IntegrationJobHandler } from './platformTypes'
import { openCredentials } from './vault'

const log = logger.child({ component: 'integrations-jobs' })

export const STUCK_RUNNING_MS = 10 * 60 * 1000
export const BACKOFF_SECONDS = [60, 300, 1800, 7200, 21_600] as const

const handlers = new Map<string, IntegrationJobHandler>()

export function registerIntegrationJobHandler(kind: string, handler: IntegrationJobHandler): void {
  handlers.set(kind, handler)
}

export interface EnqueueIntegrationJobInput {
  connectionId: string
  organizationId: string
  kind: string
  payload?: Record<string, unknown>
  idempotencyKey?: string
  runAfter?: Date
  maxAttempts?: number
}

export async function enqueueIntegrationJob(input: EnqueueIntegrationJobInput): Promise<string> {
  const payload = input.payload ? (JSON.parse(JSON.stringify(input.payload)) as object) : undefined
  return withTenant(input.organizationId, async (tx) => {
    if (input.idempotencyKey) {
      const existing = await tx.integrationJob.findUnique({
        where: {
          connectionId_idempotencyKey: {
            connectionId: input.connectionId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        select: { id: true },
      })
      if (existing) {
        await tx.integrationJob.update({
          where: { id: existing.id },
          data: { payload, ...(input.runAfter && { runAfter: input.runAfter }) },
        })
        return existing.id
      }
    }

    const job = await tx.integrationJob.create({
      data: {
        connectionId: input.connectionId,
        organizationId: input.organizationId,
        kind: input.kind,
        payload,
        idempotencyKey: input.idempotencyKey ?? null,
        runAfter: input.runAfter ?? new Date(),
        maxAttempts: input.maxAttempts ?? 5,
      },
      select: { id: true },
    })
    return job.id
  })
}

async function claimJob(organizationId: string, jobId: string): Promise<boolean> {
  return withTenant(organizationId, async (tx) => {
    const r = await tx.integrationJob.updateMany({
      where: { id: jobId, organizationId, status: 'queued' },
      data: {
        status: 'running',
        lockedAt: new Date(),
        startedAt: new Date(),
        // Release the coalesce key once running so new edits enqueue fresh work.
        idempotencyKey: null,
      },
    })
    return r.count === 1
  })
}

export async function runIntegrationJob(organizationId: string, jobId: string): Promise<void> {
  if (!(await claimJob(organizationId, jobId))) return

  const loaded = await withTenant(organizationId, async (tx) => {
    const job = await tx.integrationJob.findFirst({
      where: { id: jobId, organizationId },
    })
    if (!job) return null
    const conn = await tx.integrationConnection.findFirst({
      where: { id: job.connectionId, organizationId },
    })
    return { job, conn }
  })

  if (!loaded || !loaded.conn) return

  const { job, conn } = loaded
  if (conn.status !== 'active' && conn.status !== 'error') {
    await withTenant(organizationId, (tx) =>
      tx.integrationJob.updateMany({
        where: { id: jobId, organizationId },
        data: { status: 'failed', finishedAt: new Date(), error: `Connection is ${conn.status}` },
      })
    )
    return
  }

  const handler = handlers.get(job.kind)
  if (!handler) {
    await withTenant(organizationId, (tx) =>
      tx.integrationJob.updateMany({
        where: { id: jobId, organizationId },
        data: { status: 'dead', finishedAt: new Date(), error: `Unknown job handler: ${job.kind}` },
      })
    )
    await writeConnectionLog({
      organizationId,
      connectionId: conn.id,
      jobId,
      level: 'error',
      message: `Job ${job.kind} dead-lettered: unknown handler`,
    })
    return
  }

  const credentials = openCredentials(conn.credentials)
  const settings = (conn.settings as Record<string, unknown> | null) ?? {}
  const oauth = getOAuthSpec(conn.connectorId) ?? undefined
  const ctxLog = async (
    level: 'info' | 'warn' | 'error',
    message: string,
    details?: Record<string, unknown>
  ) =>
    writeConnectionLog({
      organizationId,
      connectionId: conn.id,
      jobId,
      level,
      message,
      details,
    })

  const http = createConnectorHttp({
    connectionId: conn.id,
    organizationId,
    credentials,
    auth: { oauth },
    log: ctxLog,
  })

  try {
    const outcome = await handler(
      {
        connectionId: conn.id,
        organizationId,
        connectorId: conn.connectorId,
        credentials,
        settings,
        http,
        log: ctxLog,
      },
      (job.payload as Record<string, unknown> | null) ?? {}
    )

    await withTenant(organizationId, async (tx) => {
      await tx.integrationJob.updateMany({
        where: { id: jobId, organizationId },
        data: {
          status: 'done',
          finishedAt: new Date(),
          attempts: job.attempts + 1,
          error: null,
        },
      })
      await tx.integrationConnection.updateMany({
        where: { id: conn.id, organizationId },
        data: {
          lastSyncAt: new Date(),
          ...(conn.status === 'error' && { status: 'active', lastError: null }),
        },
      })
    })

    if (outcome?.summary) {
      await ctxLog('info', `${job.kind}: ${outcome.summary}`)
    }
    if (outcome?.rescheduleInSeconds) {
      await enqueueIntegrationJob({
        connectionId: conn.id,
        organizationId,
        kind: job.kind,
        payload: (job.payload as Record<string, unknown> | null) ?? undefined,
        runAfter: new Date(Date.now() + outcome.rescheduleInSeconds * 1000),
      })
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const attempts = job.attempts + 1
    const dead = attempts >= job.maxAttempts
    const backoffSec = BACKOFF_SECONDS[Math.min(attempts - 1, BACKOFF_SECONDS.length - 1)]

    await withTenant(organizationId, (tx) =>
      tx.integrationJob.updateMany({
        where: { id: jobId, organizationId },
        data: {
          status: dead ? 'dead' : 'queued',
          attempts,
          error: message.slice(0, 1000),
          finishedAt: dead ? new Date() : null,
          runAfter: dead ? new Date() : new Date(Date.now() + backoffSec * 1000),
          lockedAt: null,
        },
      })
    )
    await ctxLog(
      dead ? 'error' : 'warn',
      `${job.kind} failed${dead ? ' (moved to dead-letter)' : `, retry in ${Math.round(backoffSec / 60)} min`}: ${message}`,
      { attempt: attempts, maxAttempts: job.maxAttempts }
    )
    if (dead) {
      await setConnectionStatus(organizationId, conn.id, 'error', message.slice(0, 500))
    }
  }
}

export async function recoverStuckIntegrationJobs(): Promise<number> {
  const cutoff = new Date(Date.now() - STUCK_RUNNING_MS)
  const orgs = await db.organization.findMany({ take: 1000, select: { id: true } })
  let total = 0
  for (const org of orgs) {
    const r = await withTenant(org.id, (tx) =>
      tx.integrationJob.updateMany({
        where: { organizationId: org.id, status: 'running', lockedAt: { lt: cutoff } },
        data: { status: 'queued', lockedAt: null, runAfter: new Date() },
      })
    )
    total += r.count
  }
  return total
}

export async function runDueIntegrationJobs(limit = 50): Promise<number> {
  const orgs = await db.organization.findMany({ take: 1000, select: { id: true } })
  let processed = 0

  for (const org of orgs) {
    if (processed >= limit) break
    const remaining = limit - processed
    const due = await withTenant(org.id, (tx) =>
      tx.integrationJob.findMany({
        where: {
          organizationId: org.id,
          status: 'queued',
          runAfter: { lte: new Date() },
        },
        orderBy: { runAfter: 'asc' },
        take: remaining,
        select: { id: true },
      })
    )
    for (const job of due) {
      try {
        await runIntegrationJob(org.id, job.id)
        processed += 1
      } catch (err) {
        log.warn('Integration job execution error', {
          jobId: job.id,
          organizationId: org.id,
          reason: err instanceof Error ? err.message : String(err),
        })
      }
    }
  }
  return processed
}
