/**
 * Error taxonomy and the boundary between what a user sees and what only the
 * server log sees.
 *
 * Server actions previously returned `error.message` verbatim for anything that
 * was not a ZodError. That is right for the ~334 hand-written
 * `throw new Error('Service record not found')` calls -- those messages are UI
 * copy, and tests assert them -- but it is wrong for everything the
 * infrastructure throws. A Prisma failure reaches the user reading roughly:
 *
 *   Invalid `prisma.customer.create()` invocation:
 *   Unique constraint failed on the fields: (`organizationId`,`email`)
 *
 * which hands out the model name, the column names and the shape of the query.
 * Only two places in the codebase caught a Prisma error; everywhere else it
 * went straight to the browser.
 *
 * So the rule here is by provenance, not by content:
 *
 *   - AppError and plain Error are author-written and pass through. Anyone
 *     writing `throw new Error(...)` in a server action means the user to read
 *     it, and changing that silently would rewrite hundreds of messages.
 *   - Anything else -- a Prisma error, a driver error, a thrown string -- is
 *     redacted to a safe sentence and a reference code. The detail goes to the
 *     log under that same reference, so a support conversation that starts
 *     "I got error WR-4F2A" can end at the exact stack.
 *
 * New code should prefer AppError, which states the category rather than
 * leaving it to be inferred.
 */

import { type ErrorClass, type ErrorOperation, formatErrorMessageForClass } from './error-taxonomy'
import { createCorrelationId } from './request-id'

/** Categories used across the API and action surfaces. */
export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTHORIZATION_ERROR'
  | 'DEMO_READ_ONLY'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INTEGRATION_ERROR'
  | 'INTERNAL_ERROR'

/** HTTP status for each category, for route handlers that need one. */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  AUTHORIZATION_ERROR: 403,
  DEMO_READ_ONLY: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTEGRATION_ERROR: 502,
  INTERNAL_ERROR: 500,
}

/**
 * An error whose message is deliberately written for the person reading it.
 *
 * Carrying the category on the error is what lets a caller respond differently
 * to a conflict and a failed upstream without string-matching the message.
 */
export class AppError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message)
    this.name = 'AppError'
    this.code = code
    if (options?.cause !== undefined) this.cause = options.cause
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found', options?: { cause?: unknown }) {
    super('NOT_FOUND', message, options)
    this.name = 'NotFoundError'
  }
}

export class ConflictError extends AppError {
  constructor(message: string, options?: { cause?: unknown }) {
    super('CONFLICT', message, options)
    this.name = 'ConflictError'
  }
}

export class AuthorizationError extends AppError {
  constructor(message = 'Insufficient permissions', options?: { cause?: unknown }) {
    super('AUTHORIZATION_ERROR', message, options)
    this.name = 'AuthorizationError'
  }
}

export class DemoReadOnlyError extends AppError {
  constructor(
    message = 'The live demo is read-only. Start your 14-day free trial on wrmspro.com.au to create and edit data.',
    options?: { cause?: unknown }
  ) {
    super('DEMO_READ_ONLY', message, options)
    this.name = 'DemoReadOnlyError'
  }
}

export class IntegrationError extends AppError {
  /** Which external system failed, for logs and integration health. */
  readonly provider: string

  constructor(provider: string, message: string, options?: { cause?: unknown }) {
    super('INTEGRATION_ERROR', message, options)
    this.name = 'IntegrationError'
    this.provider = provider
  }
}

/**
 * Prisma error codes worth translating.
 *
 * Each maps to a sentence that says what happened without naming a table or a
 * column. Anything not listed is treated as internal and redacted entirely --
 * silence is safer than a guess about what an unknown database error revealed.
 */
const PRISMA_ERRORS: Record<string, { code: ErrorCode; message: string }> = {
  // Unique constraint failed
  P2002: { code: 'CONFLICT', message: 'That already exists.' },
  // Foreign key constraint failed
  P2003: { code: 'CONFLICT', message: 'A related record is missing or still in use.' },
  // Required relation violation
  P2014: { code: 'CONFLICT', message: 'This change would break a related record.' },
  // Record not found
  P2025: { code: 'NOT_FOUND', message: 'That record no longer exists.' },
}

/** Duck-typed rather than instanceof, so this module stays free of the Prisma runtime. */
function prismaErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null
  const candidate = error as { name?: unknown; code?: unknown }
  const isPrisma = typeof candidate.name === 'string' && candidate.name.startsWith('PrismaClient')
  const code = typeof candidate.code === 'string' ? candidate.code : null
  // Some throw sites re-throw a bare { code: 'P2002' } object; treat a P-code
  // as Prisma's regardless of whether the name survived.
  if (!isPrisma && !(code && /^P\d{4}$/.test(code))) return null
  return code
}

export type NormalizedError = {
  code: ErrorCode
  /** Honest high-level error class mapped to operation-specific copy. */
  errorClass: ErrorClass
  /** Safe to render. Never contains anything the server did not choose to say. */
  message: string
  /** Present only when the real cause was withheld; ties the user to the log. */
  reference?: string
  /** For the server log. Never returned to a client. */
  logDetail: unknown
}

const WR_QUOTE_RE = /^WR-[A-Z2-9]{6}$/

/**
 * Short, readable, case-insensitively unambiguous reference.
 *
 * Deliberately not a UUID: this gets read aloud down a phone by a service
 * advisor. The alphabet omits I, O, 0 and 1. Reuses a client/proxy-supplied
 * `WR-XXXXXX` correlation id when valid so client support quotes match logs 1:1.
 */
export function errorReference(preferred?: string | null): string {
  if (preferred && WR_QUOTE_RE.test(preferred)) return preferred
  return createCorrelationId()
}

export type NormalizeOptions = {
  /**
   * Whether a plain `Error`'s message is safe to show.
   *
   * True for server actions, where almost every throw is a hand-written
   * `new Error('Customer not found')` and the message *is* the answer.
   *
   * False where the code path calls someone else's SDK. A Stripe or S3 failure
   * arrives as an ordinary `Error` and is indistinguishable from ours by type,
   * so trusting it puts an upstream vendor in charge of what the browser sees
   * -- account ids, price ids, internal endpoints. Route handlers that talk to
   * third parties should pass false and supply their own wording.
   *
   * Defaults to true, which is the behaviour every existing caller relies on.
   */
  trustErrorMessages?: boolean
  /**
   * Distinguishes read/load queries from write/save mutations so unrecognized
   * database errors never report "Something went wrong saving that" on a read.
   */
  operation?: ErrorOperation
  /** Incoming X-Request-Id / WR-XXXXXX correlation token, if present. */
  requestId?: string | null
}

function appErrorClass(code: ErrorCode, operation?: ErrorOperation): ErrorClass {
  if (code === 'NOT_FOUND') return 'NOT_FOUND'
  if (code === 'AUTHORIZATION_ERROR') return 'AUTH_EXPIRED'
  return operation === 'read' ? 'READ_FAILED' : 'SAVE_FAILED'
}

/**
 * Turn anything thrown into a category, a message fit to show, and the detail
 * to log.
 *
 * ZodError is handled by the caller rather than here, so this module stays free
 * of a Zod dependency and withAuth keeps its field-level message formatting.
 */
export function normalizeError(error: unknown, options: NormalizeOptions = {}): NormalizedError {
  if (error instanceof AppError) {
    return {
      code: error.code,
      errorClass: appErrorClass(error.code, options.operation),
      message: error.message,
      logDetail: error,
    }
  }

  const prismaCode = prismaErrorCode(error)
  if (prismaCode) {
    const known = PRISMA_ERRORS[prismaCode]
    if (known) {
      // Translated, so no reference is needed: the user has a real answer.
      return {
        code: known.code,
        errorClass: appErrorClass(known.code, options.operation),
        message: known.message,
        logDetail: error,
      }
    }
    const reference = errorReference(options.requestId)
    const errorClass: ErrorClass = options.operation === 'read' ? 'READ_FAILED' : 'SAVE_FAILED'
    return {
      code: 'INTERNAL_ERROR',
      errorClass,
      message: formatErrorMessageForClass(errorClass, {
        operation: options.operation,
        reference,
      }),
      reference,
      logDetail: error,
    }
  }

  if (error instanceof Error && options.trustErrorMessages !== false) {
    // Author-written. The message is the point.
    return {
      code: 'INTERNAL_ERROR',
      errorClass: options.operation === 'read' ? 'READ_FAILED' : 'SAVE_FAILED',
      message: error.message,
      logDetail: error,
    }
  }

  // A thrown string or object, or -- when the caller does not trust plain
  // Errors -- anything an SDK raised. Nothing here was written for a user.
  const reference = errorReference(options.requestId)
  const fallbackClass: ErrorClass = options.operation
    ? options.operation === 'read'
      ? 'READ_FAILED'
      : 'SAVE_FAILED'
    : 'SERVER_ERROR'
  return {
    code: 'INTERNAL_ERROR',
    errorClass: fallbackClass,
    message:
      options.operation === 'read' || options.operation === 'write'
        ? formatErrorMessageForClass(fallbackClass, {
            operation: options.operation,
            reference,
          })
        : `Something went wrong. Quote ${reference} if you contact support.`,
    reference,
    logDetail: error,
  }
}
