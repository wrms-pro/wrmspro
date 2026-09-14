import { NextResponse } from 'next/server'
import { logger } from '@/lib/logger'
import { rateLimit } from '@/lib/rate-limit'

const log = logger.child({ component: 'csp-report' })

/** Browsers send small JSON documents; anything larger is not a report. */
const MAX_BODY_BYTES = 16 * 1024

/**
 * Where the browser sends Content-Security-Policy violation reports.
 *
 * The policy has shipped report-only since it was introduced, with the stated
 * plan of "watch the reports, fix what they surface, then enforce". There was
 * nowhere for a report to go: without a `report-uri`/`report-to` directive,
 * report-only mode logs to the developer console of whoever happens to be
 * looking and nothing else. This route is that destination. It writes one
 * warning line per violation, with the directive, the blocked resource and
 * the page -- enough to tell a missing allowlist entry from an actual
 * injection -- and nothing about the visitor.
 *
 * Both report formats are accepted: the legacy `application/csp-report`
 * document (`{"csp-report": {...}}`) and the Reporting API's
 * `application/reports+json` array.
 */
export async function POST(request: Request): Promise<Response> {
  // Unauthenticated by nature, so bounded: a real browser sends a handful of
  // reports per page, not hundreds a minute.
  const limited = await rateLimit(request, { limit: 60, windowMs: 60_000 })
  if (limited) return limited

  const length = Number(request.headers.get('content-length') ?? 0)
  if (length > MAX_BODY_BYTES) {
    return new NextResponse(null, { status: 413 })
  }

  let body: unknown
  try {
    body = JSON.parse(await request.text())
  } catch {
    return new NextResponse(null, { status: 400 })
  }

  for (const violation of extractViolations(body)) {
    log.warn('content security policy violation', violation)
  }

  return new NextResponse(null, { status: 204 })
}

type Violation = {
  directive: string
  blocked: string
  page: string
  disposition: string
}

function extractViolations(body: unknown): Violation[] {
  // Legacy format: one report under "csp-report".
  if (body && typeof body === 'object' && 'csp-report' in body) {
    const report = (body as { 'csp-report': Record<string, unknown> })['csp-report']
    return [fromLegacy(report)]
  }
  // Reporting API: an array of { type: 'csp-violation', body: {...} }.
  if (Array.isArray(body)) {
    return body
      .filter((entry) => entry && typeof entry === 'object' && entry.type === 'csp-violation')
      .map((entry) => fromReportingApi((entry as { body?: Record<string, unknown> }).body ?? {}))
  }
  return []
}

function fromLegacy(report: Record<string, unknown>): Violation {
  return {
    directive: text(report['effective-directive'] ?? report['violated-directive']),
    blocked: text(report['blocked-uri']),
    page: text(report['document-uri']),
    disposition: text(report.disposition),
  }
}

function fromReportingApi(body: Record<string, unknown>): Violation {
  return {
    directive: text(body.effectiveDirective),
    blocked: text(body.blockedURL),
    page: text(body.documentURL),
    disposition: text(body.disposition),
  }
}

/** A short string, whatever the browser sent; reports are untrusted input. */
function text(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 512) : ''
}
