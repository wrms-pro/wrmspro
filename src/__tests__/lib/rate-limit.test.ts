/**
 * Rate limiting has to hold across instances, and it had no tests at all.
 *
 * It was a module-scope Map. Correct for one container; at two, each counts to
 * the limit separately, so the effective limit doubles and keeps doubling. On
 * the nine endpoints it guards -- sign-in, portal sign-in, SMS request and
 * verify, share-link checkout, the backup heartbeat -- that is the difference
 * between throttling a credential-stuffing run and not.
 *
 * The counter is shared now. The behaviour worth pinning is what happens when
 * the shared counter cannot be reached, because that decision is a security
 * trade either way: fail closed and a database hiccup becomes a total sign-in
 * outage; fail open and there is no limiting during one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ db: { $queryRaw: vi.fn() } }))

import { db } from '@/lib/db'
import { __resetFallbackStore, rateLimit } from '@/lib/rate-limit'

/** The shared counter answering "this is call number n". */
const counterReturns = (n: number) =>
  vi.mocked(db.$queryRaw).mockResolvedValue([{ count: n }] as never)

const request = (ip = '203.0.113.9', path = '/api/public/auth/sign-in') =>
  new Request(`https://example.test${path}`, { headers: { 'cf-connecting-ip': ip } })

beforeEach(() => {
  vi.resetAllMocks()
  __resetFallbackStore()
})

describe('rateLimit', () => {
  it('allows a request inside the limit', async () => {
    counterReturns(3)
    expect(await rateLimit(request(), { limit: 5, windowMs: 60_000 })).toBeNull()
  })

  it('allows the request that reaches the limit exactly', async () => {
    counterReturns(5)
    expect(await rateLimit(request(), { limit: 5, windowMs: 60_000 })).toBeNull()
  })

  it('refuses the one after that', async () => {
    counterReturns(6)
    const response = await rateLimit(request(), { limit: 5, windowMs: 60_000 })
    expect(response?.status).toBe(429)
  })

  it('tells the caller when to come back', async () => {
    counterReturns(99)
    const response = await rateLimit(request(), { limit: 5, windowMs: 60_000 })
    const retryAfter = Number(response?.headers.get('Retry-After'))
    expect(retryAfter).toBeGreaterThan(0)
    expect(retryAfter).toBeLessThanOrEqual(60)
  })

  describe('the counter key', () => {
    it('separates callers', async () => {
      counterReturns(1)
      await rateLimit(request('198.51.100.1'), { limit: 5 })
      await rateLimit(request('198.51.100.2'), { limit: 5 })

      const buckets = vi.mocked(db.$queryRaw).mock.calls.map((c) => JSON.stringify(c))
      expect(buckets[0]).not.toBe(buckets[1])
    })

    it('separates endpoints', async () => {
      counterReturns(1)
      await rateLimit(request('198.51.100.1', '/a'), { limit: 5 })
      await rateLimit(request('198.51.100.1', '/b'), { limit: 5 })

      const buckets = vi.mocked(db.$queryRaw).mock.calls.map((c) => JSON.stringify(c))
      expect(buckets[0]).not.toBe(buckets[1])
    })

    it('prefers cf-connecting-ip over a client-supplied x-forwarded-for', async () => {
      // Proxies append to x-forwarded-for rather than replacing it, so its
      // first entry is whatever the client sent. Trusting it would let a caller
      // pick a fresh bucket per request and never be limited.
      counterReturns(1)
      const spoofed = new Request('https://example.test/x', {
        headers: { 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.2.3.4' },
      })
      await rateLimit(spoofed, { limit: 5 })
      expect(JSON.stringify(vi.mocked(db.$queryRaw).mock.calls[0])).toContain('203.0.113.9')
    })
  })

  describe('when the shared counter is unreachable', () => {
    it('still limits, per process', async () => {
      // Degraded rather than absent. Failing closed instead would turn a
      // database hiccup into a total sign-in outage, which is the worse of the
      // two failures for an endpoint people need to reach.
      vi.mocked(db.$queryRaw).mockRejectedValue(new Error('connection refused'))
      const caller = request('192.0.2.7')

      for (let i = 0; i < 3; i++) {
        expect(await rateLimit(caller, { limit: 3, windowMs: 60_000 })).toBeNull()
      }
      const blocked = await rateLimit(caller, { limit: 3, windowMs: 60_000 })
      expect(blocked?.status).toBe(429)
    })

    it('keeps separate fallback counts per caller', async () => {
      vi.mocked(db.$queryRaw).mockRejectedValue(new Error('down'))
      await rateLimit(request('192.0.2.1'), { limit: 1 })
      await rateLimit(request('192.0.2.1'), { limit: 1 })

      // A different caller is unaffected by the first one's exhausted budget.
      expect(await rateLimit(request('192.0.2.2'), { limit: 1 })).toBeNull()
    })
  })
})
