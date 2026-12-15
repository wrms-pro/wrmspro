import { createCorrelationId, REQUEST_ID_HEADER } from '@/lib/request-id'
import {
  type ErrorClass,
  type ErrorOperation,
  type TaxonomyResult,
  mapStatusOrCodeToErrorClass,
} from '@/lib/error-taxonomy'
import { enqueueOfflineMutation } from '@/lib/offline-queue'

export const RESILIENT_BYPASS_HEADER = 'x-resilient-bypass'

const SAFE_READ_METHODS = new Set(['GET', 'HEAD'])
const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export class ResilientFetchError extends Error {
  readonly taxonomy: TaxonomyResult
  readonly status?: number
  readonly requestId: string

  constructor(taxonomy: TaxonomyResult, requestId: string, status?: number) {
    super(taxonomy.message)
    this.name = 'ResilientFetchError'
    this.taxonomy = taxonomy
    this.requestId = requestId
    this.status = status
  }
}

export type ResilientFetchOptions = {
  /** Override fetch implementation (defaults to global fetch). */
  fetchImpl?: typeof fetch
  /** Called once on 401 before retrying the original request. */
  refreshSession?: () => Promise<boolean>
  /** Called if retry after 401 still returns 401. */
  redirectToLogin?: (returnTo: string) => void
  /** Override sleep for exponential backoff retries (used by unit tests). */
  sleep?: (ms: number) => Promise<void>
  /** Max retries for transient 5xx / network errors on reads (default 3). */
  maxReadRetries?: number
  /** Base delay in ms for read backoff (default 150ms -> 150, 300, 600 + jitter). */
  baseDelayMs?: number
  /** Optional explicit operation classification; inferred from method when omitted. */
  operation?: ErrorOperation
  /** Explicit returnTo path when redirecting after expired session. */
  returnTo?: string
  /** Optional online detector override. */
  isOnline?: () => boolean
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function defaultReturnTo(): string {
  if (typeof window === 'undefined') return '/dashboard'
  return `${window.location.pathname}${window.location.search}`
}

function defaultRedirectToLogin(returnTo: string): void {
  if (typeof window === 'undefined') return
  window.location.href = `/login?returnTo=${encodeURIComponent(returnTo)}`
}

async function defaultRefreshSession(fetchImpl: typeof fetch): Promise<boolean> {
  try {
    const res = await fetchImpl('/api/public/auth/get-session', {
      method: 'GET',
      credentials: 'include',
      headers: { [RESILIENT_BYPASS_HEADER]: '1' },
    })
    if (!res.ok) return false
    const body = (await res.json().catch(() => null)) as { user?: { id?: string } } | null
    return Boolean(body?.user?.id)
  } catch {
    return false
  }
}

function resolveMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase()
  if (typeof Request !== 'undefined' && input instanceof Request) {
    return input.method.toUpperCase()
  }
  return 'GET'
}

function resolveUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

function computeBackoffDelay(attempt: number, baseDelayMs: number): number {
  const exp = baseDelayMs * 2 ** attempt
  const jitter = Math.floor(Math.random() * Math.max(10, Math.floor(baseDelayMs * 0.25)))
  return exp + jitter
}

export async function resilientFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: ResilientFetchOptions = {}
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args))
  const sleep = options.sleep ?? defaultSleep
  const maxReadRetries = options.maxReadRetries ?? 3
  const baseDelayMs = options.baseDelayMs ?? 150
  const method = resolveMethod(input, init)
  const url = resolveUrl(input)
  const isRead = options.operation ? options.operation === 'read' : SAFE_READ_METHODS.has(method)
  const operation: ErrorOperation = isRead ? 'read' : 'write'
  const isOnline =
    options.isOnline ??
    (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false))

  const headers = new Headers(init.headers)
  const requestId = headers.get(REQUEST_ID_HEADER) || createCorrelationId()
  headers.set(REQUEST_ID_HEADER, requestId)

  let idempotencyKey = headers.get('idempotency-key') || undefined
  if (!isRead && MUTATION_METHODS.has(method) && !idempotencyKey) {
    idempotencyKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${requestId}`
    headers.set('Idempotency-Key', idempotencyKey)
  }

  // Offline write: queue immediately without blocking or mutating page layout.
  if (!isRead && !isOnline() && idempotencyKey) {
    const bodyText = typeof init.body === 'string' ? init.body : undefined
    const headerRecord: Record<string, string> = {}
    headers.forEach((value, key) => {
      headerRecord[key] = value
    })
    enqueueOfflineMutation({
      idempotencyKey,
      requestId,
      url,
      method,
      headers: headerRecord,
      body: bodyText,
      lastError: 'Device offline',
    })
    return new Response(
      JSON.stringify({
        queued: true,
        pendingSync: true,
        idempotencyKey,
        requestId,
        errorClass: 'OFFLINE' satisfies ErrorClass,
        message: mapStatusOrCodeToErrorClass({ operation: 'write', online: false }).message,
      }),
      {
        status: 202,
        headers: {
          'Content-Type': 'application/json',
          [REQUEST_ID_HEADER]: requestId,
        },
      }
    )
  }

  const refreshSession = options.refreshSession ?? (() => defaultRefreshSession(fetchImpl))
  const redirectToLogin = options.redirectToLogin ?? defaultRedirectToLogin
  const returnTo = options.returnTo ?? defaultReturnTo()

  let authRefreshed = false
  const totalAttempts = isRead ? maxReadRetries + 1 : 1

  for (let attempt = 0; attempt < totalAttempts; attempt++) {
    try {
      const response = await fetchImpl(input, { ...init, headers })

      // 401 handling: silent refresh ONCE -> retry original request ONCE -> login redirect.
      if (response.status === 401 && !authRefreshed) {
        authRefreshed = true
        await refreshSession()
        const retryAfterRefresh = await fetchImpl(input, { ...init, headers })
        if (retryAfterRefresh.status !== 401) {
          if (retryAfterRefresh.status >= 500 && isRead && attempt < totalAttempts - 1) {
            await sleep(computeBackoffDelay(attempt, baseDelayMs))
            continue
          }
          return retryAfterRefresh
        }
        redirectToLogin(returnTo)
        return retryAfterRefresh
      }

      if (response.status === 401) {
        redirectToLogin(returnTo)
        return response
      }

      if (response.status >= 500 && isRead && attempt < totalAttempts - 1) {
        await sleep(computeBackoffDelay(attempt, baseDelayMs))
        continue
      }

      return response
    } catch (err) {
      if (isRead && attempt < totalAttempts - 1 && isOnline()) {
        await sleep(computeBackoffDelay(attempt, baseDelayMs))
        continue
      }

      // Write failed due to network interruption: park for non-blocking sync if JSON/text body
      if (!isRead && idempotencyKey && headers.get('x-offline-replay') !== '1') {
        const bodyText = typeof init.body === 'string' ? init.body : undefined
        const headerRecord: Record<string, string> = {}
        headers.forEach((value, key) => {
          headerRecord[key] = value
        })
        enqueueOfflineMutation({
          idempotencyKey,
          requestId,
          url,
          method,
          headers: headerRecord,
          body: bodyText,
          lastError: err instanceof Error ? err.message : 'Network error',
          parkImmediately: true,
        })
        return new Response(
          JSON.stringify({
            queued: true,
            pendingSync: true,
            idempotencyKey,
            requestId,
            errorClass: 'OFFLINE' satisfies ErrorClass,
            message: mapStatusOrCodeToErrorClass({ operation: 'write', online: false }).message,
          }),
          {
            status: 202,
            headers: {
              'Content-Type': 'application/json',
              [REQUEST_ID_HEADER]: requestId,
            },
          }
        )
      }

      const taxonomy = mapStatusOrCodeToErrorClass({
        operation,
        online: isOnline(),
        code: isOnline() ? 'INTERNAL_ERROR' : 'OFFLINE',
        reference: requestId,
      })
      throw new ResilientFetchError(taxonomy, requestId)
    }
  }

  const fallbackTaxonomy = mapStatusOrCodeToErrorClass({
    operation,
    status: 500,
    reference: requestId,
  })
  throw new ResilientFetchError(fallbackTaxonomy, requestId, 500)
}
