/**
 * What reaches the user, and what does not.
 *
 * Server actions returned error.message verbatim for anything that was not a
 * ZodError. That is correct for the hand-written throws -- they are UI copy --
 * and wrong for anything the infrastructure raised. A Prisma failure arrived in
 * the browser naming the model, the columns and the query.
 */
import { describe, expect, it } from 'vitest'
import {
  AppError,
  AuthorizationError,
  ConflictError,
  ERROR_STATUS,
  errorReference,
  IntegrationError,
  NotFoundError,
  normalizeError,
} from '@/lib/errors'

/** A realistic PrismaClientKnownRequestError, message and all. */
function prismaError(code: string) {
  const error = new Error(
    'Invalid `prisma.customer.create()` invocation:\n\n' +
      'Unique constraint failed on the fields: (`organizationId`,`email`)'
  )
  error.name = 'PrismaClientKnownRequestError'
  ;(error as Error & { code: string }).code = code
  return error
}

describe('normalizeError', () => {
  describe('author-written errors pass through', () => {
    it('keeps a plain Error message, because it is UI copy', () => {
      // ~334 call sites throw these deliberately and 46 tests assert them.
      const result = normalizeError(new Error('Service record not found'))
      expect(result.message).toBe('Service record not found')
      expect(result.reference).toBeUndefined()
    })

    it('keeps an AppError message and its category', () => {
      const result = normalizeError(new ConflictError('That barcode is already in use.'))
      expect(result).toMatchObject({
        code: 'CONFLICT',
        message: 'That barcode is already in use.',
      })
    })

    it('carries the category of each AppError subclass', () => {
      expect(normalizeError(new NotFoundError()).code).toBe('NOT_FOUND')
      expect(normalizeError(new AuthorizationError()).code).toBe('AUTHORIZATION_ERROR')
      expect(normalizeError(new IntegrationError('xero', 'Xero is unavailable')).code).toBe(
        'INTEGRATION_ERROR'
      )
    })

    it('records which system failed on an integration error', () => {
      const error = new IntegrationError('xero', 'Xero is unavailable')
      expect(error.provider).toBe('xero')
    })
  })

  describe('Prisma errors are never shown as-is', () => {
    it('does not leak the model, the columns or the query', () => {
      const result = normalizeError(prismaError('P2002'))
      expect(result.message).not.toContain('prisma.customer.create')
      expect(result.message).not.toContain('organizationId')
      expect(result.message).not.toContain('email')
      expect(result.message).not.toContain('Unique constraint')
    })

    it('translates the codes worth explaining', () => {
      expect(normalizeError(prismaError('P2002'))).toMatchObject({ code: 'CONFLICT' })
      expect(normalizeError(prismaError('P2025'))).toMatchObject({ code: 'NOT_FOUND' })
      expect(normalizeError(prismaError('P2003'))).toMatchObject({ code: 'CONFLICT' })
    })

    it('gives a translated error no reference code, because it is already an answer', () => {
      expect(normalizeError(prismaError('P2002')).reference).toBeUndefined()
    })

    it('redacts an unrecognised database error rather than guessing', () => {
      const result = normalizeError(prismaError('P9999'))
      expect(result.code).toBe('INTERNAL_ERROR')
      expect(result.message).not.toContain('prisma')
      expect(result.reference).toMatch(/^WR-/)
      expect(result.message).toContain(result.reference as string)
    })

    it('recognises a bare thrown { code } object, which some call sites re-throw', () => {
      const result = normalizeError({ code: 'P2002', meta: { target: ['organizationId', 'key'] } })
      expect(result.code).toBe('CONFLICT')
    })

    it('always keeps the original for the log', () => {
      const original = prismaError('P2002')
      expect(normalizeError(original).logDetail).toBe(original)
    })
  })

  describe('anything else is redacted', () => {
    it.each([
      ['a string'],
      [42],
      [null],
      [undefined],
      [{ oops: true }],
    ])('redacts a thrown %s', (thrown) => {
      const result = normalizeError(thrown)
      expect(result.code).toBe('INTERNAL_ERROR')
      expect(result.reference).toMatch(/^WR-/)
    })

    it('still hands the raw value to the log', () => {
      expect(normalizeError('boom').logDetail).toBe('boom')
    })
  })
})

describe('errorReference', () => {
  it('is short enough to read down a phone', () => {
    expect(errorReference()).toMatch(/^WR-[A-Z2-9]{6}$/)
  })

  it('omits the characters that get misheard or mistyped', () => {
    // No I, O, 0 or 1.
    const sample = Array.from({ length: 200 }, () => errorReference()).join('')
    expect(sample).not.toMatch(/[IO01]/)
  })

  it('does not repeat', () => {
    const seen = new Set(Array.from({ length: 500 }, () => errorReference()))
    expect(seen.size).toBe(500)
  })
})

describe('ERROR_STATUS', () => {
  it('maps every category to a status', () => {
    expect(ERROR_STATUS.VALIDATION_ERROR).toBe(400)
    expect(ERROR_STATUS.AUTHORIZATION_ERROR).toBe(403)
    expect(ERROR_STATUS.DEMO_READ_ONLY).toBe(403)
    expect(ERROR_STATUS.NOT_FOUND).toBe(404)
    expect(ERROR_STATUS.CONFLICT).toBe(409)
    expect(ERROR_STATUS.RATE_LIMITED).toBe(429)
    expect(ERROR_STATUS.INTEGRATION_ERROR).toBe(502)
    expect(ERROR_STATUS.INTERNAL_ERROR).toBe(500)
  })
})

describe('AppError', () => {
  it('keeps the cause for the log without putting it in the message', () => {
    const cause = prismaError('P2002')
    const error = new AppError('CONFLICT', 'That already exists.', { cause })
    expect(error.cause).toBe(cause)
    expect(error.message).toBe('That already exists.')
  })
})
