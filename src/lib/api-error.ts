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
 *     `TQ-XXXXXX` reference, and the real cause goes to the log under that
 *     reference, with the request id and tenant already bound.
 */

import { NextResponse } from 'next/server'
import { ERROR_STATUS, normalizeError } from '@/lib/errors'
import { requestLogger } from '@/lib/request-context'

export type ApiErrorOptions = {
  /**
   * What to tell the client when the real cause cannot be shown. Should say
   * which operation failed -- "Failed to generate PDF" -- not what went wrong.
   */
  fallback: string
  /** Overrides the status derived from the error's category. */
  status?: number
  /** Bound to the log line. `organizationId` and `userId` are worth passing. */
  context?: Record<string, unknown>
  /**
   * Extra fields for the response body, for routes whose clients expect an
   * envelope. The public form endpoints answer `{ success: false, error }`, and
   * dropping `success` would break the page reading it.
   */
  extra?: Record<string, unknown>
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
  { fallback, status, context = {}, extra }: ApiErrorOptions
): Promise<NextResponse> {
  // trustErrorMessages: false -- see the note above about whose Error it is.
  const normalized = normalizeError(error, { trustErrorMessages: false })
  const withheld = Boolean(normalized.reference)

  const log = await requestLogger(context)
  log.error(withheld ? fallback : normalized.message, {
    code: normalized.code,
    ...(normalized.reference ? { reference: normalized.reference } : {}),
    err: normalized.logDetail,
  })

  return NextResponse.json(
    {
      ...extra,
      error: withheld ? fallback : normalized.message,
      code: normalized.code,
      ...(normalized.reference ? { reference: normalized.reference } : {}),
    },
    { status: status ?? ERROR_STATUS[normalized.code] }
  )
}
