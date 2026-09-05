/**
 * The webhook delivery worker, under row-level security.
 *
 * Two things are being proved here, and they are different in kind.
 *
 * **Isolation.** `webhook_deliveries` carries no `organizationId` of its own —
 * it reaches its tenant through `webhookId`, and the policies do not cover it.
 * So nothing in the database stops a delivery id from one workshop being
 * handed to another workshop's sweep; the `webhook: { organizationId }` clause
 * on the claim is what stops it, and if that clause were dropped the row would
 * be claimed, the secret loaded and the POST sent. These tests fail if it goes.
 *
 * **Shape.** The claim, the HTTP POST and the outcome write must be three
 * phases rather than one transaction. Not a style preference: a transaction
 * held open across a ten-second timeout on someone else's server is a
 * connection hostage, and a throw would roll back the very row recording that
 * the delivery failed. `check:network-in-tx` enforces this statically; the test
 * below enforces it dynamically, by asking at the moment `fetch` is called
 * whether a transaction is open.
 *
 * `withTenant` is the real implementation throughout — mocking it would leave
 * these asserting that a stub was called.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/logger', () => ({
  logger: {
    child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  },
}))

// The real one does DNS. What it decides is `ssrf.test.ts`'s business.
vi.mock('@/features/webhooks/Lib/ssrf', () => ({
  checkWebhookUrl: vi.fn(async () => ({ ok: true })),
}))

vi.mock('@/lib/db', () => ({
  db: {
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
    organization: { findMany: vi.fn() },
    webhookDelivery: {
      updateMany: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    webhook: { update: vi.fn() },
  },
}))

import { db } from '@/lib/db'
import { checkWebhookUrl } from '@/features/webhooks/Lib/ssrf'
import {
  deliverOnce,
  processDueDeliveries,
  recoverStuckDeliveries,
} from '@/features/webhooks/Lib/deliver'

const ORG_A = 'org-a'
const ORG_B = 'org-b'

/** How many transactions are open right now. Read by the fetch stub. */
let openTransactions = 0

/** Every `set_config` the run issued, in order — one per transaction opened. */
let declaredTenants: string[] = []

function activeWebhook(overrides: Record<string, unknown> = {}) {
  return {
    id: 'del-1',
    event: 'job.completed',
    payload: JSON.stringify({ hello: 'world' }),
    attempt: 0,
    maxAttempts: 5,
    webhookId: 'wh-1',
    webhook: {
      id: 'wh-1',
      url: 'https://example.test/hook',
      secret: 'whsec_deadbeef',
      isActive: true,
      organizationId: ORG_A,
    },
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  openTransactions = 0
  declaredTenants = []

  // Implementations go in after the reset above, never before it — a reset
  // wipes them, and the failure reads as Prisma misbehaving.
  vi.mocked(db.$executeRaw).mockImplementation((async (strings: unknown, ...values: unknown[]) => {
    declaredTenants.push(String(values[1]))
    return 1
  }) as never)

  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) => {
    openTransactions++
    try {
      return await fn(db)
    } finally {
      openTransactions--
    }
  }) as never)

  vi.mocked(checkWebhookUrl).mockResolvedValue({ ok: true })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('ok', { status: 200 }))
  )
})

describe('deliverOnce — isolation', () => {
  it("does not claim, load or deliver another workshop's delivery", async () => {
    // What the database does when the claim's organisation clause matches
    // nothing: zero rows updated.
    vi.mocked(db.webhookDelivery.updateMany).mockResolvedValue({ count: 0 } as never)

    await deliverOnce('del-belonging-to-a', ORG_B)

    expect(vi.mocked(db.webhookDelivery.findUnique)).not.toHaveBeenCalled()
    expect(vi.mocked(fetch)).not.toHaveBeenCalled()
    expect(vi.mocked(db.webhook.update)).not.toHaveBeenCalled()
  })

  it('scopes the claim by the owning webhook, not by the delivery id alone', async () => {
    vi.mocked(db.webhookDelivery.updateMany).mockResolvedValue({ count: 0 } as never)

    await deliverOnce('del-1', ORG_A)

    expect(vi.mocked(db.webhookDelivery.updateMany)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'del-1',
          webhook: { organizationId: ORG_A },
        }),
      })
    )
  })

  it('leaves nothing claimed when the delivery belongs elsewhere', async () => {
    // The order matters: refusing *after* a successful claim would park the row
    // in `inflight` until the stuck sweep rescued it five minutes later, over
    // and over. Refusing at the claim leaves the row exactly as it was.
    vi.mocked(db.webhookDelivery.updateMany).mockResolvedValue({ count: 0 } as never)

    await deliverOnce('del-1', ORG_B)

    expect(vi.mocked(db.webhookDelivery.update)).not.toHaveBeenCalled()
  })

  it('declares the organisation to Postgres before touching anything', async () => {
    vi.mocked(db.webhookDelivery.updateMany).mockResolvedValue({ count: 1 } as never)
    vi.mocked(db.webhookDelivery.findUnique).mockResolvedValue(activeWebhook() as never)
    vi.mocked(db.webhookDelivery.update).mockResolvedValue({} as never)
    vi.mocked(db.webhook.update).mockResolvedValue({ failureCount: 0, isActive: true } as never)

    await deliverOnce('del-1', ORG_A)

    // Two transactions — claim-and-load, then finalize — and both declared.
    expect(declaredTenants).toEqual([ORG_A, ORG_A])
  })
})

describe('deliverOnce — three phases, not one transaction', () => {
  beforeEach(() => {
    vi.mocked(db.webhookDelivery.updateMany).mockResolvedValue({ count: 1 } as never)
    vi.mocked(db.webhookDelivery.findUnique).mockResolvedValue(activeWebhook() as never)
    vi.mocked(db.webhookDelivery.update).mockResolvedValue({} as never)
    vi.mocked(db.webhook.update).mockResolvedValue({ failureCount: 0, isActive: true } as never)
  })

  it('sends with no transaction open', async () => {
    let openWhenSending = -1
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        openWhenSending = openTransactions
        return new Response('ok', { status: 200 })
      })
    )

    await deliverOnce('del-1', ORG_A)

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)
    expect(openWhenSending).toBe(0)
  })

  it('records a failed delivery in its own transaction, so the throw cannot take it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('ECONNREFUSED')
      })
    )

    await deliverOnce('del-1', ORG_A)

    expect(vi.mocked(db.webhookDelivery.update)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'del-1' },
        data: expect.objectContaining({
          status: 'retrying',
          errorMessage: 'ECONNREFUSED',
        }),
      })
    )
  })

  it('never lets a delivery failure escape', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('DNS exploded')
      })
    )

    await expect(deliverOnce('del-1', ORG_A)).resolves.toBeUndefined()
  })
})

describe('deliverOnce — outcomes', () => {
  beforeEach(() => {
    vi.mocked(db.webhookDelivery.updateMany).mockResolvedValue({ count: 1 } as never)
    vi.mocked(db.webhookDelivery.update).mockResolvedValue({} as never)
  })

  it('clears the failure counter on success', async () => {
    vi.mocked(db.webhookDelivery.findUnique).mockResolvedValue(activeWebhook() as never)
    vi.mocked(db.webhook.update).mockResolvedValue({ failureCount: 0, isActive: true } as never)

    await deliverOnce('del-1', ORG_A)

    expect(vi.mocked(db.webhook.update)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'wh-1' },
        data: expect.objectContaining({ failureCount: 0 }),
      })
    )
  })

  it('auto-disables a webhook that has failed twenty times', async () => {
    vi.mocked(db.webhookDelivery.findUnique).mockResolvedValue(
      // Last permitted attempt, so the failure is final rather than a retry.
      activeWebhook({ attempt: 4, maxAttempts: 5 }) as never
    )
    vi.mocked(db.webhook.update).mockResolvedValue({ failureCount: 20, isActive: true } as never)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 }))
    )

    await deliverOnce('del-1', ORG_A)

    expect(vi.mocked(db.webhook.update)).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: false } })
    )
  })

  it('does not send to a disabled webhook, and says so on the row', async () => {
    vi.mocked(db.webhookDelivery.findUnique).mockResolvedValue(
      activeWebhook({
        webhook: {
          id: 'wh-1',
          url: 'https://example.test/hook',
          secret: 'whsec_deadbeef',
          isActive: false,
          organizationId: ORG_A,
        },
      }) as never
    )

    await deliverOnce('del-1', ORG_A)

    expect(vi.mocked(fetch)).not.toHaveBeenCalled()
    expect(vi.mocked(db.webhookDelivery.update)).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: 'failed', errorMessage: 'webhook is disabled' },
      })
    )
  })

  it('stops before the network when the target is not a safe address', async () => {
    vi.mocked(db.webhookDelivery.findUnique).mockResolvedValue(activeWebhook() as never)
    vi.mocked(db.webhook.update).mockResolvedValue({ failureCount: 1, isActive: true } as never)
    vi.mocked(checkWebhookUrl).mockResolvedValue({ ok: false, reason: 'private address' })

    await deliverOnce('del-1', ORG_A)

    expect(vi.mocked(fetch)).not.toHaveBeenCalled()
    expect(vi.mocked(db.webhookDelivery.update)).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          // forceFinal: an address we refuse today we will refuse in six hours.
          status: 'failed',
          errorMessage: 'target rejected: private address',
        }),
      })
    )
  })
})

describe('processDueDeliveries — one workshop at a time', () => {
  it('asks each organisation separately, scoped to its own webhooks', async () => {
    vi.mocked(db.organization.findMany).mockResolvedValue([{ id: ORG_A }, { id: ORG_B }] as never)
    vi.mocked(db.webhookDelivery.findMany).mockResolvedValue([] as never)

    const count = await processDueDeliveries(100)

    expect(count).toBe(0)
    expect(vi.mocked(db.webhookDelivery.findMany)).toHaveBeenCalledTimes(2)
    expect(declaredTenants).toEqual([ORG_A, ORG_B])
    for (const org of [ORG_A, ORG_B]) {
      expect(vi.mocked(db.webhookDelivery.findMany)).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ webhook: { organizationId: org } }),
          take: 100,
        })
      )
    }
  })

  it("delivers a workshop's due rows under that workshop's id", async () => {
    vi.mocked(db.organization.findMany).mockResolvedValue([{ id: ORG_B }] as never)
    vi.mocked(db.webhookDelivery.findMany).mockResolvedValue([{ id: 'del-9' }] as never)
    // Claim refused, which is enough: the point is which organisation was
    // named on the way in.
    vi.mocked(db.webhookDelivery.updateMany).mockResolvedValue({ count: 0 } as never)

    const count = await processDueDeliveries(100)

    expect(count).toBe(1)
    expect(vi.mocked(db.webhookDelivery.updateMany)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ webhook: { organizationId: ORG_B } }),
      })
    )
  })

  it('keeps going after one workshop fails', async () => {
    vi.mocked(db.organization.findMany).mockResolvedValue([{ id: ORG_A }, { id: ORG_B }] as never)
    vi.mocked(db.webhookDelivery.findMany).mockImplementation((async (args: {
      where: { webhook: { organizationId: string } }
    }) => {
      if (args.where.webhook.organizationId === ORG_A) throw new Error('deadlock')
      return [{ id: 'del-9' }]
    }) as never)
    vi.mocked(db.webhookDelivery.updateMany).mockResolvedValue({ count: 0 } as never)

    const count = await processDueDeliveries(100)

    // org-a contributed nothing, org-b was still visited.
    expect(count).toBe(1)
  })
})

describe('recoverStuckDeliveries', () => {
  it('sweeps every workshop at once, because delivery rows carry no policy', async () => {
    vi.mocked(db.webhookDelivery.updateMany).mockResolvedValue({ count: 3 } as never)

    const recovered = await recoverStuckDeliveries()

    expect(recovered).toBe(3)
    // No transaction, because there is nothing to declare: the statement names
    // one unpoliced table and filters on a status and a timestamp.
    expect(declaredTenants).toEqual([])
    expect(vi.mocked(db.webhookDelivery.updateMany)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'inflight' }),
        data: expect.objectContaining({ status: 'retrying' }),
      })
    )
  })
})
