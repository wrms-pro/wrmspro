/**
 * A bad minute at the licence server must not revoke a good licence.
 *
 * This action already knew that: an unreachable server falls back to the
 * cached result rather than storing a `false` nobody reported. But the check
 * was `if (response.ok)` with no else, so a 503 skipped the fallback, left
 * `valid` at its `false` initialiser and stored that -- the outcome the
 * fallback exists to prevent, reached by the other door.
 *
 * The scheduled sweep in `cron/check-licenses.ts` had the same split and is
 * fixed alongside this. There, an authoritative answer is the only thing that
 * writes at all.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

type Upsert = {
  where: { organizationId_key: { organizationId: string; key: string } }
  update: { value: string }
}

const upsert = vi.fn((args: Upsert) => args)
const findMany = vi.fn()
vi.mock('@/lib/db', () => {
  // The transaction runs its callback against this same object, so the upserts
  // land on the spy above. It used to resolve to [] without calling anything,
  // which was right when the writes were an array batch and wrong the moment
  // they moved inside withTenant: nothing ran, and the assertions read
  // undefined rather than a value.
  const client: Record<string, unknown> = {
    appSetting: {
      upsert: (a: Upsert) => upsert(a),
      findMany: (a: unknown) => findMany(a),
      deleteMany: vi.fn(),
    },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(async (fn: (c: unknown) => unknown) => fn(client)),
  }
  return { db: client }
})

vi.mock('@/lib/with-auth', () => ({
  withAuth: async (fn: (ctx: { organizationId: string; userId: string }) => Promise<unknown>) => {
    try {
      return { success: true, data: await fn({ organizationId: 'org', userId: 'user' }) }
    } catch (error) {
      return { success: false, error: (error as Error).message }
    }
  },
}))

vi.mock('@/lib/demo', () => ({ demoGuard: () => undefined }))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))

const { validateLicense } = await import('@/features/settings/Actions/validateLicense')

/** What the action decided to store for a key, as a string. */
function stored(key: string): string | undefined {
  const call = upsert.mock.calls
    .map((c) => c[0])
    .find((a) => a.where.organizationId_key.key === key)
  return call?.update.value
}

const CACHED_VALID = [
  { key: 'license.valid', value: 'true' },
  { key: 'license.plan', value: 'white-label' },
  { key: 'license.expiresAt', value: '2099-01-01T00:00:00.000Z' },
]

describe('validateLicense', () => {
  beforeEach(() => {
    upsert.mockClear()
    findMany.mockResolvedValue(CACHED_VALID)
  })

  it('keeps the cached licence when the server returns an error status', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) })

    await validateLicense('KEY-1')

    expect(stored('license.valid'), 'a 503 must not revoke a valid licence').toBe('true')
    expect(stored('license.plan')).toBe('white-label')
  })

  it('keeps the cached licence when the server cannot be reached', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('ETIMEDOUT'))

    await validateLicense('KEY-1')

    expect(stored('license.valid'), 'a timeout must not revoke a valid licence').toBe('true')
  })

  it('records a revocation the server actually reports', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ valid: false }),
    })

    await validateLicense('KEY-1')

    expect(
      stored('license.valid'),
      'a 200 saying the licence is invalid is an answer and must be stored'
    ).toBe('false')
  })

  it('stores what a good licence reports', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ valid: true, plan: 'white-label', expiresAt: '2030-01-01' }),
    })

    await validateLicense('KEY-1')

    expect(stored('license.valid')).toBe('true')
    expect(stored('license.plan')).toBe('white-label')
    expect(stored('license.expiresAt')).toBe('2030-01-01')
  })
})
