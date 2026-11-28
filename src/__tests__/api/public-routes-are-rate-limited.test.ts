/**
 * Every public route either limits its caller or says why it does not.
 *
 * Thirteen of twenty-one had no ceiling, and the asymmetry is what gave it
 * away: the invoice share-PDF was limited at 20/min while the quote and
 * inspection PDFs beside it were not, though all three render synchronously in
 * the request path. The portal's SMS verify was limited at 5/min while the
 * magic-link verify beside it was not, though both are a guess at a token that
 * grants a customer session.
 *
 * Those were omissions rather than decisions, which is exactly what a new
 * route copied from an old one will keep being. The allowlist below is for the
 * routes that genuinely should not be limited, each with the reason, so
 * "unlimited" has to be argued for rather than defaulted into.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withoutComments } from '../helpers/strip-comments'

const APP = join(process.cwd(), 'src/app')

/** Routes that carry no limit, and why that is right. */
const UNLIMITED: Record<string, string> = {
  'api/public/logo/route.ts': 'static branding image, fetched on every page render',
  'api/public/logo/[orgId]/route.ts': 'static branding image, fetched on every page render',
  'api/public/portal-bg/[orgId]/route.ts': 'static branding image, fetched on every page render',
  'api/public/files/[orgId]/[token]/[...path]/route.ts':
    'a share page loads every attachment at once; a per-caller ceiling would break a document with many files',
  'api/public/whatsapp-media/[token]/route.ts':
    'single short-lived signed link, and the media is loaded by the recipient once',
  'api/public/portal/[orgId]/auth/logout/route.ts':
    'destroys the callers own session; there is nothing to gain by repeating it',
  '(public)/blog/rss.xml/route.ts':
    'force-static, so it is built once at deploy time from markdown on disk and ' +
    'served from the edge cache -- there is no per-request server work to limit. ' +
    'Adding rateLimit() would mean taking a Request, which forces the route ' +
    'dynamic and turns a free static asset into a server invocation per hit: ' +
    'worse for both cost and the denial-of-service case the limit exists for.',
}

function publicRoutes(): { name: string; source: string }[] {
  const found: { name: string; source: string }[] = []
  const { readdirSync, statSync } = require('node:fs') as typeof import('node:fs')

  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) walk(full)
      else if (entry === 'route.ts') {
        const name = full
          .slice(APP.length + 1)
          .split('\\')
          .join('/')
        if (name.startsWith('api/public/') || name.startsWith('(public)/')) {
          found.push({ name, source: withoutComments(readFileSync(full, 'utf8')) })
        }
      }
    }
  }
  walk(APP)
  return found
}

const routes = publicRoutes()

describe('public routes', () => {
  it('found the routes to check', () => {
    // Vacuity guard: a moved directory would otherwise report a clean sweep.
    expect(routes.length, 'the sweep found almost no public routes').toBeGreaterThanOrEqual(15)
  })

  it.each(routes.map((r) => [r.name, r.source]))('%s', (name, source) => {
    if (name in UNLIMITED) return
    expect(
      source,
      `${name} is public and has no rate limit. Add one, or add it to UNLIMITED ` +
        'in this file with the reason it does not need one.'
    ).toContain('rateLimit(')
  })

  it('the allowlist still describes routes that exist', () => {
    const names = new Set(routes.map((r) => r.name))
    const stale = Object.keys(UNLIMITED).filter((name) => !names.has(name))
    expect(
      stale,
      'UNLIMITED names a route that is gone. Delete the entry: a stale exemption ' +
        'silently covers whatever takes its path next.'
    ).toEqual([])
  })

  it('no allowlisted route quietly gained a limit', () => {
    // Then the exemption is wrong rather than merely unused, and the reason
    // recorded beside it is misleading.
    const contradicted = Object.keys(UNLIMITED).filter((name) =>
      routes.find((r) => r.name === name)?.source.includes('rateLimit(')
    )
    expect(contradicted, 'these are limited after all; remove them from UNLIMITED').toEqual([])
  })
})
