import { beforeEach, describe, expect, it, vi } from 'vitest'

const loggedErrors: Array<{ message: string; meta: Record<string, unknown> }> = []

vi.mock('next/headers', () => ({
  headers: vi.fn(
    async () =>
      new Headers({
        'x-request-id': 'WR-LQB4FX',
        'x-pathname': '/api/work-orders',
      })
  ),
}))

vi.mock('@/lib/request-context', () => ({
  requestLogger: vi.fn(async () => ({
    error: (message: string, meta: Record<string, unknown> = {}) => {
      loggedErrors.push({ message, meta })
    },
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    child: () => ({}) as never,
  })),
}))

type StoredIdempotencyRow = {
  id: string
  organizationId: string
  userId: string | null
  idempotencyKey: string
  route: string
  method: string
  requestHash: string
  statusCode: number
  responseBody: unknown
  expiresAt: Date
}

type HeartbeatRow = {
  instanceId: string
  pid: number
  hostname: string
  startedAt: Date
  lastSeenAt: Date
  expiresAt: Date
}

const idempotencyStore = new Map<string, StoredIdempotencyRow>()
const heartbeatStore = new Map<string, HeartbeatRow>()

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (_orgId: string, fn: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      idempotencyRecord: {
        findUnique: async ({
          where,
        }: {
          where: {
            organizationId_idempotencyKey: { organizationId: string; idempotencyKey: string }
          }
        }) => {
          const { organizationId, idempotencyKey } = where.organizationId_idempotencyKey
          return idempotencyStore.get(`${organizationId}:${idempotencyKey}`) ?? null
        },
        upsert: async ({
          where,
          create,
          update,
        }: {
          where: {
            organizationId_idempotencyKey: { organizationId: string; idempotencyKey: string }
          }
          create: Omit<StoredIdempotencyRow, 'id'>
          update: Partial<StoredIdempotencyRow>
        }) => {
          const { organizationId, idempotencyKey } = where.organizationId_idempotencyKey
          const mapKey = `${organizationId}:${idempotencyKey}`
          const prev = idempotencyStore.get(mapKey)
          const row: StoredIdempotencyRow = prev
            ? { ...prev, ...update }
            : { id: `idem-${idempotencyStore.size + 1}`, ...create }
          idempotencyStore.set(mapKey, row)
          return row
        },
      },
    }
    return fn(tx)
  }),
}))

vi.mock('@/lib/db', () => ({
  db: {
    instanceHeartbeat: {
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { instanceId: string }
        create: HeartbeatRow
        update: Partial<HeartbeatRow>
      }) => {
        const existing = heartbeatStore.get(where.instanceId)
        const row = existing ? { ...existing, ...update } : create
        heartbeatStore.set(where.instanceId, row)
        return row
      },
      findMany: async ({ where }: { where: { expiresAt: { gt: Date } } }) => {
        return [...heartbeatStore.values()].filter((r) => r.expiresAt > where.expiresAt.gt)
      },
    },
  },
}))

import { apiError } from '@/lib/api-error'
import { ConflictError } from '@/lib/errors'
import { executeWithIdempotency } from '@/lib/idempotency'
import { checkSingleInstanceHeartbeat } from '@/lib/instance-guard'
import {
  OFFLINE_QUEUE_STORAGE_KEY,
  enqueueOfflineMutation,
  readOfflineQueue,
  replayOfflineQueue,
} from '@/lib/offline-queue'
import { REQUEST_ID_HEADER } from '@/lib/request-id'
import { resilientFetch } from '@/lib/resilient-fetch'

describe('resilience integration suite', () => {
  beforeEach(() => {
    loggedErrors.length = 0
    idempotencyStore.clear()
    heartbeatStore.clear()
    window.localStorage.removeItem(OFFLINE_QUEUE_STORAGE_KEY)
  })

  it('401 path: attempts silent refresh once, retries original request once, succeeds on 200', async () => {
    let calls = 0
    const refreshSession = vi.fn(async () => true)
    const redirectToLogin = vi.fn()

    const response = await resilientFetch(
      '/api/work-orders',
      { method: 'GET' },
      {
        fetchImpl: async () => {
          calls++
          if (calls === 1) return new Response(null, { status: 401 })
          return new Response(JSON.stringify({ ok: true }), { status: 200 })
        },
        refreshSession,
        redirectToLogin,
        returnTo: '/work-orders',
      }
    )

    expect(response.status).toBe(200)
    expect(calls).toBe(2)
    expect(refreshSession).toHaveBeenCalledTimes(1)
    expect(redirectToLogin).not.toHaveBeenCalled()
  })

  it('401 path: redirects to /login with returnTo when retry still fails 401', async () => {
    const refreshSession = vi.fn(async () => false)
    const redirectToLogin = vi.fn()

    const response = await resilientFetch(
      '/api/work-orders',
      { method: 'GET' },
      {
        fetchImpl: async () => new Response(null, { status: 401 }),
        refreshSession,
        redirectToLogin,
        returnTo: '/vehicles/cmxn8u19v00001kjn7nxioyp5',
      }
    )

    expect(response.status).toBe(401)
    expect(refreshSession).toHaveBeenCalledTimes(1)
    expect(redirectToLogin).toHaveBeenCalledWith('/vehicles/cmxn8u19v00001kjn7nxioyp5')
  })

  it('500 read path: retries up to 3 times with exponential backoff before recovering', async () => {
    const delays: number[] = []
    let calls = 0

    const response = await resilientFetch(
      '/api/work-orders',
      { method: 'GET' },
      {
        baseDelayMs: 50,
        maxReadRetries: 3,
        sleep: async (ms) => {
          delays.push(ms)
        },
        fetchImpl: async (_input, init) => {
          calls++
          const hdrs = new Headers(init?.headers)
          expect(hdrs.get(REQUEST_ID_HEADER)).toMatch(/^WR-[A-Z2-9]{6}$/)
          if (calls < 4) return new Response('Server error', { status: 500 })
          return new Response(JSON.stringify({ data: [] }), { status: 200 })
        },
      }
    )

    expect(response.status).toBe(200)
    expect(calls).toBe(4)
    expect(delays).toHaveLength(3)
    expect(delays[1]).toBeGreaterThan(delays[0])
    expect(delays[2]).toBeGreaterThan(delays[1])
  })

  it('offline queue: replays on reconnect with identical Idempotency-Key and parks failures non-blocking', async () => {
    enqueueOfflineMutation({
      idempotencyKey: 'idem-offline-1',
      requestId: 'WR-OFFL23',
      url: '/api/protected/support',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ subject: 'Help' }),
    })

    // First replay fails -> stays parked rather than crashing or losing work
    const failedSummary = await replayOfflineQueue(
      async () => new Response('Unavailable', { status: 503 })
    )
    expect(failedSummary.parked).toBe(1)
    expect(readOfflineQueue()[0].status).toBe('parked')

    // Manual retry with includeParked succeeds -> cleared and kept exact Idempotency-Key
    let sentKey: string | null = null
    const recovered = await replayOfflineQueue(
      async (_url, init) => {
        sentKey = new Headers(init?.headers).get('Idempotency-Key')
        return new Response(JSON.stringify({ sent: true }), { status: 200 })
      },
      { includeParked: true }
    )
    expect(sentKey).toBe('idem-offline-1')
    expect(recovered.total).toBe(0)
  })

  it('idempotency: executing same key twice creates one record and rejects mismatched payload', async () => {
    let executions = 0
    const execute = async () => {
      executions++
      return { statusCode: 201, body: { id: `record-${executions}` } }
    }

    const first = await executeWithIdempotency({
      organizationId: 'org-a',
      userId: 'user-1',
      idempotencyKey: 'key-123',
      route: '/api/protected/support',
      method: 'POST',
      payload: { subject: 'Brake pads' },
      execute,
    })
    const second = await executeWithIdempotency({
      organizationId: 'org-a',
      userId: 'user-1',
      idempotencyKey: 'key-123',
      route: '/api/protected/support',
      method: 'POST',
      payload: { subject: 'Brake pads' },
      execute,
    })

    expect(executions).toBe(1)
    expect(first.replayed).toBe(false)
    expect(second.replayed).toBe(true)
    expect(second.body).toEqual(first.body)

    await expect(
      executeWithIdempotency({
        organizationId: 'org-a',
        userId: 'user-1',
        idempotencyKey: 'key-123',
        route: '/api/protected/support',
        method: 'POST',
        payload: { subject: 'Different payload' },
        execute,
      })
    ).rejects.toBeInstanceOf(ConflictError)
  })

  it('server correlation: logs structured JSON with matching X-Request-Id support quote', async () => {
    const res = await apiError(new Error('raw db failure'), {
      fallback: 'Failed to load work orders',
      operation: 'read',
      context: { organizationId: 'org-1', userId: 'user-9', route: '/api/work-orders' },
    })

    const body = (await res.json()) as Record<string, unknown>
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe('WR-LQB4FX')
    expect(body.reference).toBe('WR-LQB4FX')
    expect(body.errorClass).toBe('READ_FAILED')
    expect(loggedErrors[0].meta).toMatchObject({
      requestId: 'WR-LQB4FX',
      route: '/api/work-orders',
      orgId: 'org-1',
      userId: 'user-9',
      errorClass: 'READ_FAILED',
      statusCode: 500,
    })
    expect(typeof loggedErrors[0].meta.stackRef).toBe('string')
  })

  it('single-instance guard: flags CRITICAL violation when another active instance row exists', async () => {
    const now = new Date()
    heartbeatStore.set('wrms-other-999', {
      instanceId: 'wrms-other-999',
      pid: 999,
      hostname: 'node-2',
      startedAt: now,
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + 60_000),
    })

    const status = await checkSingleInstanceHeartbeat({ instanceId: 'wrms-self-111', now })
    expect(status.ok).toBe(false)
    expect(status.activeCount).toBe(2)
    expect(status.warning).toContain('CRITICAL')
  })
})
