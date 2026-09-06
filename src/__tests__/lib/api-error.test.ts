/**
 * What a route handler is allowed to tell the browser when something fails.
 *
 * withAuth has split errors by provenance since Phase 1; route handlers never
 * did. Fourteen of them returned `error.message` verbatim, and routes are
 * exactly where the third-party SDKs are -- Stripe, storage, mail. Those raise
 * ordinary `Error`s, indistinguishable by type from a hand-written
 * `new Error('Customer not found')`, so passing the message through lets an
 * upstream vendor decide what the browser sees.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/request-context', () => ({
  requestLogger: vi.fn(),
}))

import { apiError } from '@/lib/api-error'
import { AppError, ConflictError, NotFoundError } from '@/lib/errors'
import { requestLogger } from '@/lib/request-context'

const logged: { message: string; context: Record<string, unknown> }[] = []

beforeEach(() => {
  logged.length = 0
  vi.mocked(requestLogger).mockResolvedValue({
    error: (message: string, context?: Record<string, unknown>) => {
      logged.push({ message, context: context ?? {} })
    },
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    child: () => ({}) as never,
  } as never)
})

const read = async (response: Response) => (await response.json()) as Record<string, unknown>

describe('apiError', () => {
  describe('an error from someone else’s SDK', () => {
    // The case that motivated this.
    const stripeish = new Error(
      'No such price: price_1QxyzABC for account acct_1H2j3k. See https://stripe.com/docs'
    )

    it('does not put the SDK’s message in the response', async () => {
      const body = await read(await apiError(stripeish, { fallback: 'Could not open billing' }))
      expect(body.error).toBe('Could not open billing')
      expect(JSON.stringify(body)).not.toContain('price_1QxyzABC')
      expect(JSON.stringify(body)).not.toContain('acct_1H2j3k')
    })

    it('gives the caller a reference that ties them to the log', async () => {
      const response = await apiError(stripeish, { fallback: 'Could not open billing' })
      const body = await read(response)

      expect(body.reference).toMatch(/^WR-[A-Z2-9]{6}$/)
      expect(logged).toHaveLength(1)
      expect(logged[0].context.reference).toBe(body.reference)
    })

    it('keeps the real cause in the log, where it is useful', async () => {
      await apiError(stripeish, { fallback: 'Could not open billing' })
      expect(logged[0].context.err).toBe(stripeish)
    })

    it('answers 500', async () => {
      const response = await apiError(stripeish, { fallback: 'Could not open billing' })
      expect(response.status).toBe(500)
    })
  })

  describe('an error the application wrote', () => {
    it('shows an AppError message, because it was written to be read', async () => {
      const response = await apiError(new NotFoundError('That vehicle no longer exists'), {
        fallback: 'Failed to load vehicle',
      })
      const body = await read(response)

      expect(body.error).toBe('That vehicle no longer exists')
      expect(body.reference).toBeUndefined()
      expect(response.status).toBe(404)
    })

    it('derives the status from the error category', async () => {
      expect((await apiError(new ConflictError('Already booked'), { fallback: 'x' })).status).toBe(
        409
      )
      expect(
        (await apiError(new AppError('RATE_LIMITED', 'Slow down'), { fallback: 'x' })).status
      ).toBe(429)
    })

    it('lets the route override the status', async () => {
      const response = await apiError(new Error('anything'), { fallback: 'x', status: 422 })
      expect(response.status).toBe(422)
    })
  })

  describe('things that are not Errors at all', () => {
    it.each([
      ['a thrown string', 'kaboom'],
      ['a thrown object', { code: 'weird' }],
      ['undefined', undefined],
      ['null', null],
    ])('%s is redacted rather than rendered', async (_label, thrown) => {
      const body = await read(await apiError(thrown, { fallback: 'Upload failed' }))
      expect(body.error).toBe('Upload failed')
      expect(body.reference).toMatch(/^WR-/)
    })
  })

  it('binds the context it is given to the log line', async () => {
    await apiError(new Error('boom'), {
      fallback: 'Failed',
      context: { organizationId: 'org-9', route: 'quotes-pdf' },
    })
    expect(vi.mocked(requestLogger)).toHaveBeenCalledWith({
      organizationId: 'org-9',
      route: 'quotes-pdf',
    })
  })

  it('always logs, whatever it decides to return', async () => {
    // Rule 11: the client seeing a generic sentence is fine; nobody seeing the
    // cause is not.
    await apiError(new NotFoundError('gone'), { fallback: 'x' })
    await apiError(new Error('sdk failure'), { fallback: 'x' })
    expect(logged).toHaveLength(2)
  })
})
