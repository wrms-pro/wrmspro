import { NextResponse } from 'next/server'
import { CLIENT_IP_HEADER } from '@/lib/client-ip'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'rate-limit' })

/**
 * Rate limiting that holds across instances.
 *
 * This was a module-scope `Map`. Correct for one container, and at two each
 * counts to the limit on its own, so the effective limit doubles -- and keeps
 * doubling with every instance added. On the endpoints it guards, that is the
 * difference between throttling a credential-stuffing run and not throttling
 * it: sign-in, portal sign-in, SMS code request and verify, share-link
 * checkout, and the backup heartbeat.
 *
 * Counters live in Postgres. Nine call sites, all low-volume public endpoints
 * with limits between 5 and 20 a minute, so a round-trip per check is
 * affordable in a way it would not be on a hot path.
 *
 * Fixed windows, not sliding: the window index is part of the key, so a new
 * window is simply a new row and nothing has to be reset or swept on the read
 * path. The cost is burstiness at a boundary -- a caller can spend its budget
 * at the end of one window and again at the start of the next. For "5 sign-in
 * attempts a minute" that is an acceptable trade against the complexity of a
 * sliding window, and it is worth knowing rather than discovering.
 */

interface RateLimitEntry {
  count: number
  resetAt: number
}

/**
 * Per-process fallback, used only when the shared counter is unreachable.
 *
 * Not the primary store any more, but not removed either: if the database is
 * unavailable, limiting badly beats not limiting at all, and the alternative --
 * failing closed -- would turn a database hiccup into a total sign-in outage.
 */
const fallbackStore = new Map<string, RateLimitEntry>()

setInterval(
  () => {
    const now = Date.now()
    for (const [key, entry] of fallbackStore) {
      if (now > entry.resetAt) fallbackStore.delete(key)
    }
  },
  5 * 60 * 1000
)

/** Who is calling, as well as it can be established from the headers. */
function callerKey(request: Request): string {
  // The proxy resolves one trustworthy address per request and overwrites
  // anything a client sent under that name -- see src/lib/client-ip.ts. On
  // the real deployment none of the raw headers below could be trusted:
  // cf-connecting-ip and x-real-ip are whatever the client typed when there
  // is no Cloudflare or nginx to set them, and the first x-forwarded-for hop
  // is the client's own, so a caller rotating a fake header rotated its
  // bucket and the limit on SMS codes and sign-in attempts meant nothing.
  const forwarded = request.headers.get('x-forwarded-for')
  const ip =
    request.headers.get(CLIENT_IP_HEADER) ||
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-real-ip') ||
    forwarded?.split(',')[0]?.trim() ||
    'unknown'
  return `${ip}:${new URL(request.url).pathname}`
}

function tooManyRequests(retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    { error: 'Too many requests. Please try again later.' },
    { status: 429, headers: { 'Retry-After': String(Math.max(1, retryAfterSeconds)) } }
  )
}

/**
 * Count this request against its window.
 *
 * Returns null when the request may proceed, or a 429 when it may not.
 */
export async function rateLimit(
  request: Request,
  { limit = 30, windowMs = 60_000 }: { limit?: number; windowMs?: number } = {}
): Promise<NextResponse | null> {
  const key = callerKey(request)
  const now = Date.now()
  const windowIndex = Math.floor(now / windowMs)
  const windowEnds = (windowIndex + 1) * windowMs

  try {
    // One statement, so two instances counting the same caller cannot both read
    // the same value and both write limit-1.
    const rows = await db.$queryRaw<{ count: number }[]>`
      INSERT INTO "rate_limit_counters" ("bucket", "count", "expiresAt")
      VALUES (${`${key}:${windowIndex}`}, 1, ${new Date(windowEnds)})
      ON CONFLICT ("bucket") DO UPDATE
        SET "count" = "rate_limit_counters"."count" + 1
      RETURNING "count"
    `
    const count = Number(rows[0]?.count ?? 1)
    return count > limit ? tooManyRequests(Math.ceil((windowEnds - now) / 1000)) : null
  } catch (error) {
    log.warn('Shared rate-limit counter unavailable; falling back to this process', {
      err: error,
    })
    return fallbackLimit(key, limit, windowMs, now)
  }
}

/** The old behaviour, kept for when the shared counter cannot be reached. */
function fallbackLimit(
  key: string,
  limit: number,
  windowMs: number,
  now: number
): NextResponse | null {
  const entry = fallbackStore.get(key)

  if (!entry || now > entry.resetAt) {
    fallbackStore.set(key, { count: 1, resetAt: now + windowMs })
    return null
  }

  entry.count++
  if (entry.count > limit) {
    return tooManyRequests(Math.ceil((entry.resetAt - now) / 1000))
  }
  return null
}

/** Exposed so tests can start from a known state. */
export const __resetFallbackStore = (): void => fallbackStore.clear()
