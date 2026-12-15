/**
 * Shared correlation header and support-quote identifier helpers.
 *
 * Edge-safe: imported by `src/proxy.ts` (middleware), client fetch wrappers,
 * server actions, and API error handlers so a client-visible `WR-XXXXXX`
 * support quote is the exact `X-Request-Id` logged on the server.
 */
export const REQUEST_ID_HEADER = 'x-request-id'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Readable, unambiguous 6-character support reference (`WR-XXXXXX`). */
export function createCorrelationId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  let suffix = ''
  for (const byte of bytes) {
    suffix += ALPHABET[byte % ALPHABET.length]
  }
  return `WR-${suffix}`
}

/**
 * Accept only bounded printable ASCII request IDs from incoming headers to
 * guard against log-injection or oversized header payloads.
 */
export function sanitizeRequestId(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 64) return null
  if (!/^[A-Za-z0-9._-]+$/.test(trimmed)) return null
  return trimmed
}
