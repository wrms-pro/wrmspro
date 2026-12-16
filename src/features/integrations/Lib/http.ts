/**
 * Resilient per-connection HTTP client for WRMS Pro connectors.
 * Adapted from TorqVoice (Elastic License 2.0).
 *
 * All DB reads/writes use `withTenant(organizationId, ...)` cleanly separated
 * from external `fetch` calls so no network I/O ever holds a DB transaction.
 */

import { withTenant } from '@/lib/tenant-db'
import { needsRefresh, refreshToken, resolveClient } from './oauthPlatform'
import {
  type ConnectorHttp,
  ConnectorHttpError,
  type LogLevel,
  type OAuth2Spec,
  type OAuthCredentials,
} from './platformTypes'
import { openCredentials, sealCredentials } from './vault'

const MAX_RETRIES = 3
const refreshLocks = new Map<string, Promise<OAuthCredentials>>()

export interface HttpAuth {
  oauth?: OAuth2Spec
  headers?: (credentials: Record<string, unknown>) => Record<string, string>
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

function requestIdOf(res: Response): string | null {
  return res.headers.get('intuit_tid') ?? res.headers.get('x-request-id') ?? null
}

function retryDelayMs(attempt: number, res: Response | null): number {
  const retryAfter = res?.headers.get('retry-after')
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds)) return Math.min(seconds, 60) * 1000
  }
  const base = [500, 2000, 5000][attempt] ?? 5000
  return base + Math.floor(Math.random() * 500)
}

/**
 * Refreshes an OAuth token under an in-process per-connection mutex so
 * parallel workers share one token refresh (preventing QuickBooks-style
 * rotating refresh token invalidation).
 */
export async function refreshUnderLock(
  connectionId: string,
  organizationId: string,
  spec: OAuth2Spec,
  force = false
): Promise<OAuthCredentials> {
  const inflight = refreshLocks.get(connectionId)
  if (inflight) return inflight

  const run = (async () => {
    const row = await withTenant(organizationId, (tx) =>
      tx.integrationConnection.findFirst({
        where: { id: connectionId, organizationId },
        select: { credentials: true },
      })
    )
    const current = openCredentials(row?.credentials) as unknown as OAuthCredentials
    if (!force && !needsRefresh(current)) return current

    const client = resolveClient(spec, current as unknown as Record<string, unknown>)
    if (!client) throw new Error('No OAuth client configured for this connection')

    const next = await refreshToken({ spec, client, credentials: current })

    await withTenant(organizationId, (tx) =>
      tx.integrationConnection.updateMany({
        where: { id: connectionId, organizationId },
        data: { credentials: sealCredentials(next as unknown as Record<string, unknown>) },
      })
    )
    return next
  })()

  refreshLocks.set(connectionId, run)
  try {
    return await run
  } finally {
    refreshLocks.delete(connectionId)
  }
}

export function createConnectorHttp(input: {
  connectionId: string
  organizationId: string
  credentials: Record<string, unknown>
  auth: HttpAuth
  log: (level: LogLevel, message: string, details?: Record<string, unknown>) => Promise<void>
  shouldRetry?: (status: number, body: string, method: string) => boolean
  retryDelayOverrideMs?: (attempt: number, res: Response | null) => number
}): ConnectorHttp {
  let credentials = input.credentials

  const authHeaders = async (force: boolean): Promise<Record<string, string>> => {
    if (input.auth.oauth) {
      const oauth = credentials as unknown as OAuthCredentials
      if (force || needsRefresh(oauth)) {
        const fresh = await refreshUnderLock(
          input.connectionId,
          input.organizationId,
          input.auth.oauth,
          force
        )
        credentials = fresh as unknown as Record<string, unknown>
      }
      const scheme = input.auth.oauth.authScheme ?? 'Bearer'
      return {
        Authorization: `${scheme} ${(credentials as unknown as OAuthCredentials).accessToken}`,
      }
    }
    if (input.auth.headers) return input.auth.headers(credentials)
    const token = typeof credentials.accessToken === 'string' ? credentials.accessToken : ''
    return token ? { Authorization: `Bearer ${token}` } : {}
  }

  const doFetch = async (url: string, init?: RequestInit): Promise<Response> => {
    let forceRefresh = false
    let last: Response | null = null
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const headers = new Headers(init?.headers)
      for (const [k, v] of Object.entries(await authHeaders(forceRefresh))) {
        if (!headers.has(k)) headers.set(k, v)
      }
      forceRefresh = false

      let res: Response
      try {
        res = await fetch(url, { ...init, headers })
      } catch (err) {
        if (attempt === MAX_RETRIES) {
          await input.log('error', `Network failure contacting ${url}`, {
            error: err instanceof Error ? err.message : String(err),
          })
          throw err
        }
        const delay = input.retryDelayOverrideMs
          ? input.retryDelayOverrideMs(attempt, null)
          : retryDelayMs(attempt, null)
        await sleep(delay)
        continue
      }

      if (res.status === 401 && input.auth.oauth && attempt === 0) {
        forceRefresh = true
        continue
      }

      if (res.status === 429 || res.status >= 500) {
        const body = await res
          .clone()
          .text()
          .catch(() => '')
        const method = init?.method?.toUpperCase() ?? 'GET'
        const canRetry = input.shouldRetry ? input.shouldRetry(res.status, body, method) : true
        if (canRetry && attempt < MAX_RETRIES) {
          const delay = input.retryDelayOverrideMs
            ? input.retryDelayOverrideMs(attempt, res)
            : retryDelayMs(attempt, res)
          await input.log('warn', `HTTP ${res.status} on ${method}, retrying`, {
            attempt: attempt + 1,
          })
          await sleep(delay)
          last = res
          continue
        }
      }

      if (!res.ok) {
        const body = await res.text().catch(() => '')
        const rid = requestIdOf(res)
        await input.log('error', `HTTP ${res.status} response from provider`, {
          status: res.status,
          requestId: rid,
        })
        throw new ConnectorHttpError(res.status, body, rid)
      }
      return res
    }
    throw new ConnectorHttpError(
      last?.status ?? 503,
      'Retries exhausted',
      requestIdOf(last as Response)
    )
  }

  return {
    fetch: doFetch,
    async json<T = unknown>(url: string, init?: RequestInit): Promise<T> {
      const res = await doFetch(url, init)
      if (res.status === 204) return undefined as T
      return (await res.json()) as T
    },
  }
}
