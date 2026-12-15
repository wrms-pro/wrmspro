/**
 * The error path for route handlers.
 *
 * Server actions have had this since Phase 1: `withAuth` catches, splits the
 * error by provenance, redacts what the server did not choose to say, and logs
 * the real cause against a reference the user can quote. Route handlers had
 * none of it. Forty-four catch blocks across the API did their own thing, and
 * fourteen of them returned `error.message` straight to the browser.
 *
 * That is worse in a route than in an action, because routes are where the
 * third-party SDKs live. A Stripe failure is an ordinary `Error` -- same type
 * as `new Error('Customer not found')` -- so passing its message through hands
 * an upstream vendor the pen: account ids, price ids, internal endpoints, all
 * rendered in a toast.
 *
 * What this does:
 *
 *   - `AppError` keeps its message and its status. It was written to be read.
 *   - A Prisma constraint violation with a known translation keeps that.
 *   - Everything else returns the route's own `fallback` wording plus a
 *     `WR-XXXXXX` reference, and the real cause goes to the log under that
 *     reference, with the request id and tenant already bound.
 */

import { headers } from 'next/headers'
import { NextResponse } from 'next/server'
import { ERROR_STATUS, normalizeError } from '@/lib/errors'
import { extractStackRef } from '@/lib/error-taxonomy'
import { requestLogger } from '@/lib/request-context'
import { REQUEST_ID_HEADER } from '@/lib/request-id'

export type ApiErrorOptions = {
  /**
   * What to tell the client when the real cause cannot be shown. Should say
   * which operation failed -- "Failed to generate PDF" -- not what went wrong.
   */
  fallback: string
  /** Overrides the status derived from the error's category. */
  status?: number
  /** Operation type for honest taxonomy classification. */
  operation?: 'read' | 'write'
  /** Bound to the log line. `organizationId` and `userId` are worth passing. */
  context?: Record<string, unknown>
  /**
   * Extra fields for the response body, for routes whose clients expect an
   * envelope. The public form endpoints answer `{ success: false, error }`, and
   * dropping `success` would break the page reading it.
   */
  extra?: Record<string, unknown>
}

async function readCorrelationHeaders(): Promise<{
  requestId: string | null
  route: string | null
}> {
  try {
    const h = await headers()
    return {
      requestId: h.get(REQUEST_ID_HEADER),
      route: h.get('x-pathname'),
    }
  } catch {
    return { requestId: null, route: null }
  }
}

export type JsonErrorOptions = {
  error: string
  code?: string
  errorClass?:
    | 'READ_FAILED'
    | 'SAVE_FAILED'
    | 'AUTH_EXPIRED'
    | 'OFFLINE'
    | 'SERVER_ERROR'
    | 'NOT_FOUND'
  status: number
  route?: string
  organizationId?: string | null
  userId?: string | null
}

/**
 * Emit structured 4xx/5xx JSON logs (`requestId, route, orgId, userId, errorClass, statusCode, stackRef`)
 * for guard returns (401/403/400/404) and echo `X-Request-Id`.
 */
export async function apiJsonError(options: JsonErrorOptions): Promise<NextResponse> {
  const { requestId, route: headerRoute } = await readCorrelationHeaders()
  const route = options.route ?? headerRoute
  const errorClass =
    options.errorClass ??
    (options.status === 401
      ? 'AUTH_EXPIRED'
      : options.status === 404
        ? 'NOT_FOUND'
        : 'SERVER_ERROR')

  const log = await requestLogger({
    ...(options.organizationId ? { organizationId: options.organizationId } : {}),
    ...(options.userId ? { userId: options.userId } : {}),
  })
  log.warn(options.error, {
    requestId: requestId ?? null,
    route: route ?? null,
    orgId: options.organizationId ?? null,
    userId: options.userId ?? null,
    errorClass,
    statusCode: options.status,
    stackRef: extractStackRef(new Error(options.error)) ?? null,
    ...(options.code ? { code: options.code } : {}),
  })

  return NextResponse.json(
    {
      error: options.error,
      ...(options.code ? { code: options.code } : {}),
      errorClass,
    },
    {
      status: options.status,
      headers: requestId ? { [REQUEST_ID_HEADER]: requestId } : undefined,
    }
  )
}

/**
 * Log an error and turn it into the response to send.
 *
 *     } catch (error) {
 *       return apiError(error, { fallback: 'Failed to generate PDF' })
 *     }
 */
export async function apiError(
  error: unknown,
  { fallback, status, operation, context = {}, extra }: ApiErrorOptions
): Promise<NextResponse> {
  const { requestId, route: headerRoute } = await readCorrelationHeaders()
  const route = (context.route as string | undefined) ?? headerRoute

  // trustErrorMessages: false -- see the note above about whose Error it is.
  const normalized = normalizeError(error, {
    trustErrorMessages: false,
    operation,
    requestId,
  })
  const withheld = Boolean(normalized.reference)
  const resolvedStatus = status ?? ERROR_STATUS[normalized.code]
  const correlationId = requestId ?? normalized.reference

  const log = await requestLogger(context)
  log.error(withheld ? fallback : normalized.message, {
    requestId: correlationId ?? null,
    route: route ?? null,
    orgId:
      (context.orgId as string | undefined) ??
      (context.organizationId as string | undefined) ??
      null,
    userId: (context.userId as string | undefined) ?? null,
    errorClass: normalized.errorClass,
    statusCode: resolvedStatus,
    stackRef: extractStackRef(error) ?? null,
    code: normalized.code,
    ...(normalized.reference ? { reference: normalized.reference } : {}),
    err: normalized.logDetail,
  })

  return NextResponse.json(
    {
      ...extra,
      error: withheld ? fallback : normalized.message,
      code: normalized.code,
      errorClass: normalized.errorClass,
      ...(normalized.reference ? { reference: normalized.reference } : {}),
    },
    {
      status: resolvedStatus,
      headers: correlationId ? { [REQUEST_ID_HEADER]: correlationId } : undefined,
    }
  )
}
