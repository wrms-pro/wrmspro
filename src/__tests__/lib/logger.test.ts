/**
 * The logger's job is to make an operator's questions answerable, and to never
 * be the reason a secret ends up in a log aggregator.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __internals, logger } from '@/lib/logger'

const { sanitize } = __internals

describe('sanitize', () => {
  describe('secrets', () => {
    it.each([
      'password',
      'passwordHash',
      'BETTER_AUTH_SECRET',
      'apiKey',
      'api_key',
      'accessToken',
      'refresh_token',
      'authorization',
      'Cookie',
      'sessionToken',
      'webhookSecret',
      'stripeSecretKey',
      'cardNumber',
      'cvv',
      'privateKey',
      'signature',
    ])('redacts %s', (key) => {
      expect(sanitize({ [key]: 'sensitive-value' })).toEqual({ [key]: '[redacted]' })
    })

    it('redacts secrets nested anywhere in the payload', () => {
      const result = sanitize({
        integration: { xero: { config: { refreshToken: 'rt_live_abc' } } },
      }) as Record<string, Record<string, Record<string, Record<string, string>>>>
      expect(result.integration.xero.config.refreshToken).toBe('[redacted]')
    })

    it('redacts secrets inside arrays', () => {
      const result = sanitize([{ token: 'abc' }, { safe: 'yes' }]) as Array<Record<string, string>>
      expect(result[0].token).toBe('[redacted]')
      expect(result[1].safe).toBe('yes')
    })

    it('leaves ordinary fields alone', () => {
      expect(sanitize({ organizationId: 'org-1', invoiceNumber: 'INV-42' })).toEqual({
        organizationId: 'org-1',
        invoiceNumber: 'INV-42',
      })
    })
  })

  describe('errors', () => {
    it('keeps the message and stack, which a plain spread would drop', () => {
      // Error's useful fields are non-enumerable: { ...error } is {}. That is
      // how a stack trace silently goes missing from a log.
      const error = new Error('boom')
      expect({ ...error }).toEqual({})

      const result = sanitize(error) as Record<string, unknown>
      expect(result.message).toBe('boom')
      expect(result.stack).toContain('boom')
      expect(result.name).toBe('Error')
    })

    it('keeps the code, which is the first thing anyone triaging wants', () => {
      const error = Object.assign(new Error('unique violation'), { code: 'P2002' })
      expect((sanitize(error) as Record<string, unknown>).code).toBe('P2002')
    })

    it('follows the cause chain', () => {
      const root = new Error('connection refused')
      const wrapper = new Error('could not save', { cause: root })
      const result = sanitize(wrapper) as Record<string, Record<string, unknown>>
      expect(result.cause.message).toBe('connection refused')
    })
  })

  describe('pathological input cannot take the process down', () => {
    it('survives a cycle', () => {
      const cyclic: Record<string, unknown> = { name: 'loop' }
      cyclic.self = cyclic
      expect(() => JSON.stringify(sanitize(cyclic))).not.toThrow()
      expect((sanitize(cyclic) as Record<string, unknown>).self).toBe('[circular]')
    })

    it('stops descending at a depth limit', () => {
      let deep: Record<string, unknown> = { value: 'bottom' }
      for (let i = 0; i < 20; i++) deep = { nested: deep }
      expect(() => JSON.stringify(sanitize(deep))).not.toThrow()
      expect(JSON.stringify(sanitize(deep))).toContain('[depth limit]')
    })

    it('truncates a very long string rather than logging a whole file', () => {
      const result = sanitize({ body: 'x'.repeat(10_000) }) as Record<string, string>
      expect(result.body.length).toBeLessThan(2100)
      expect(result.body).toContain('[truncated]')
    })

    it('caps a long array and says how many were dropped', () => {
      const result = sanitize(Array.from({ length: 500 }, (_, i) => i)) as unknown[]
      expect(result.length).toBe(51)
      expect(result[50]).toBe('...450 more')
    })

    it('handles the primitives JSON cannot', () => {
      expect(sanitize({ big: 10n })).toEqual({ big: '10' })
      expect(sanitize({ fn: () => undefined })).toEqual({ fn: undefined })
    })
  })
})

describe('logger output', () => {
  const originalLogFormat = process.env.LOG_FORMAT
  let warn: ReturnType<typeof vi.spyOn>
  let error: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    process.env.LOG_FORMAT = 'json'
  })

  afterEach(() => {
    warn.mockRestore()
    error.mockRestore()
    process.env.LOG_FORMAT = originalLogFormat
  })

  it('emits one parseable JSON object per line', () => {
    logger.error('sync failed', { provider: 'xero' })
    const line = JSON.parse(error.mock.calls[0][0] as string)
    expect(line).toMatchObject({ level: 'error', msg: 'sync failed', provider: 'xero' })
    expect(typeof line.time).toBe('string')
  })

  it('redacts on the way out, not just in sanitize', () => {
    logger.error('auth failed', { apiKey: 'sk_live_abc123' })
    expect(error.mock.calls[0][0]).not.toContain('sk_live_abc123')
    expect(error.mock.calls[0][0]).toContain('[redacted]')
  })

  it('carries bound context onto every line a child writes', () => {
    const scoped = logger.child({ requestId: 'req-1', organizationId: 'org-7' })
    scoped.error('boom')
    expect(JSON.parse(error.mock.calls[0][0] as string)).toMatchObject({
      requestId: 'req-1',
      organizationId: 'org-7',
    })
  })

  it('lets a child add context without losing the parent binding', () => {
    logger.child({ requestId: 'req-1' }).child({ userId: 'u-2' }).error('boom')
    expect(JSON.parse(error.mock.calls[0][0] as string)).toMatchObject({
      requestId: 'req-1',
      userId: 'u-2',
    })
  })

  it('honours the level threshold', () => {
    process.env.LOG_LEVEL = 'error'
    logger.info('should not appear')
    logger.error('should appear')
    expect(warn).not.toHaveBeenCalled()
    expect(error).toHaveBeenCalledTimes(1)
    process.env.LOG_LEVEL = undefined
  })
})
