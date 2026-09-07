/**
 * No route hands a raw error message to the browser.
 *
 * Phase 1 closed this for server actions, where `withAuth` splits errors by
 * provenance. Route handlers were never covered, and routes are where the
 * third-party SDKs live: all four subscription routes returned Stripe's own
 * message, which can name a price id, an account id or an internal endpoint.
 * The three backup importers did the same with filesystem and Prisma failures.
 *
 * The rule is not "never show a message" -- an `AppError` exists precisely to
 * be shown. It is "do not show a message you did not write", which is a
 * decision `apiError` makes by provenance rather than by type.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const API = join(process.cwd(), 'src/app/api')

/**
 * Routes still allowed to interpolate a message, each with the reason.
 *
 * Anything not listed here that reads `.message` next to a response is a
 * regression, not an oversight.
 */
const ALLOWED: Record<string, string> = {
  'protected/backup/import/route.ts':
    'Wraps a failure with which stage it happened in, then rethrows. The ' +
    'enriched Error is caught by the outer handler and redacted there, so it ' +
    'reaches the log rather than the client.',
}

function routeFiles(): { rel: string; source: string }[] {
  const found: { rel: string; source: string }[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) walk(full)
      else if (entry === 'route.ts') {
        found.push({
          rel: full
            .slice(API.length + 1)
            .split(sep)
            .join('/'),
          source: readFileSync(full, 'utf8'),
        })
      }
    }
  }
  walk(API)
  return found
}

describe('routes do not leak error messages', () => {
  const files = routeFiles()

  it('found the routes', () => {
    expect(files.length).toBeGreaterThan(40)
  })

  const offenders = files
    .map(({ rel, source }) => {
      const leaks = [...source.matchAll(/\b(\w+) instanceof Error \? \1\.message/g)]
      return { rel, count: leaks.length }
    })
    .filter((f) => f.count > 0)

  it('lists every remaining site as a documented exception', () => {
    const undocumented = offenders.filter((o) => !(o.rel in ALLOWED))
    expect(
      undocumented.map((o) => o.rel),
      'A route reads error.message beside its response. Use apiError(error, ' +
        '{ fallback }) so the cause is logged and only what we wrote is shown.'
    ).toEqual([])
  })

  it('keeps the allowlist honest', () => {
    // An entry that no longer matches anything is stale and should be removed,
    // otherwise the list slowly stops describing the codebase.
    const stale = Object.keys(ALLOWED).filter((rel) => !offenders.some((o) => o.rel === rel))
    expect(stale, 'ALLOWED names a route that no longer leaks; delete it').toEqual([])
  })
})

describe('the routes that were leaking now use apiError', () => {
  const migrated = [
    'protected/subscription/billing-portal/route.ts',
    'protected/subscription/checkout/route.ts',
    'protected/subscription/upgrade/route.ts',
    'protected/subscription/upgrade-preview/route.ts',
    'protected/backup/import/route.ts',
    'protected/backup/import-invoice-ninja/route.ts',
    'protected/backup/import-lubelog/route.ts',
    'public/share/invoice/[orgId]/[token]/verify/route.ts',
    'public/share/invoice/[orgId]/[token]/checkout/route.ts',
    'public/forms/quote-response/route.ts',
    'public/forms/inspection-quote-request/route.ts',
  ]

  it.each(migrated)('%s', (rel) => {
    const source = readFileSync(join(API, rel.split('/').join(sep)), 'utf8')
    expect(source, `${rel} no longer imports apiError`).toContain('@/lib/api-error')
  })
})
