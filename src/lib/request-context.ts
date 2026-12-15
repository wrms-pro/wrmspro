import { headers } from 'next/headers'
import { logger, type Logger } from './logger'
import { REQUEST_ID_HEADER } from './request-id'

/**
 * Per-request correlation.
 *
 * The middleware stamps every request with an id and echoes it back on the
 * response, so three things that were previously unrelatable now share a key:
 * the log lines written while serving the request, the audit entries it wrote,
 * and the error reference the user was shown if it failed.
 *
 * If a load balancer or CDN has already assigned an id, the middleware keeps it
 * rather than starting a fresh trace mid-hop.
 */
export { REQUEST_ID_HEADER }

/**
 * The current request's id, or null outside a request (cron, workers, build).
 *
 * `headers()` throws when there is no request, which is a normal condition for
 * a background job rather than an error, so it is swallowed.
 */
export async function getRequestId(): Promise<string | null> {
  try {
    return (await headers()).get(REQUEST_ID_HEADER)
  } catch {
    return null
  }
}

/** The current request's pathname header set by middleware, or null. */
export async function getRequestRoute(): Promise<string | null> {
  try {
    return (await headers()).get('x-pathname')
  } catch {
    return null
  }
}

/**
 * A logger bound to the current request and, where known, the tenant and user.
 *
 * Binding the tenant is what makes "which workshop is generating this load"
 * answerable by filtering rather than by inference.
 */
export async function requestLogger(
  context: { organizationId?: string; userId?: string; [key: string]: unknown } = {}
): Promise<Logger> {
  const [requestId, route] = await Promise.all([getRequestId(), getRequestRoute()])
  return logger.child({
    ...(requestId ? { requestId } : {}),
    ...(route ? { route } : {}),
    ...context,
  })
}
