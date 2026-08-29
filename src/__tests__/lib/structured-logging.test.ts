/**
 * Background jobs log through the structured logger, not console.
 *
 * These eleven jobs run unattended. When a recurring invoice fails at 3am the
 * only artefact is the log line, and a `console.error` string cannot answer the
 * questions that actually get asked: which job, which tenant, which record.
 * Those have to be *fields*, not text spliced into a sentence.
 *
 * A logger existed before this and was imported by exactly one file, which is
 * the failure mode this test exists to prevent: the tooling is present, and
 * nothing uses it.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { logger } from '@/lib/logger'

const CRON_DIR = join(process.cwd(), 'src/lib/cron')
const API_DIR = join(process.cwd(), 'src/app/api')
const LIB_DIR = join(process.cwd(), 'src/lib')
const FEATURES_DIR = join(process.cwd(), 'src/features')

/**
 * Files still allowed to call console, each with the reason.
 *
 * Not a parking space for anything inconvenient: an entry has to explain why
 * the structured logger is the wrong tool, not why the migration was skipped.
 */
const CONSOLE_ALLOWED: Record<string, string> = {
  'lib/logger.ts': 'This module is the sink. It has to reach console eventually.',
  'features/vehicles/Components/service-page/useServiceActions.ts':
    'A browser hook -- useState, useRouter, toast. The devtools console is the ' +
    'right destination there, and a JSON line is worse to read than a sentence. ' +
    'The server logger also reads process.env, which does not belong in a bundle.',
}

function sourcesUnder(root: string, label: string): { rel: string; source: string }[] {
  const found: { rel: string; source: string }[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) {
        if (entry === '__tests__' || entry === 'generated') continue
        walk(full)
      } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
        found.push({
          rel: `${label}/${full
            .slice(root.length + 1)
            .split(sep)
            .join('/')}`,
          source: readFileSync(full, 'utf8'),
        })
      }
    }
  }
  walk(root)
  return found
}

const cronFiles = () =>
  readdirSync(CRON_DIR)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => ({ name: f, source: readFileSync(join(CRON_DIR, f), 'utf8') }))

describe('cron jobs use the structured logger', () => {
  const files = cronFiles()

  it('found the jobs', () => {
    // Guards the sweep: a moved directory would otherwise pass vacuously.
    expect(files.length).toBeGreaterThanOrEqual(11)
  })

  it.each(files.map((f) => [f.name, f.source]))('%s writes no raw console output', (name, src) => {
    const calls = src.match(/console\.(log|info|warn|error|debug)\(/g) ?? []
    expect(calls, `${name} still calls console directly`).toEqual([])
  })

  // A file in lib/cron that registers no CronJob is infrastructure rather than
  // a job -- job-lease.ts, for instance -- and binds `component`, not `job`.
  // Defining it by what the file does beats keeping a list of exceptions.
  const jobs = files.filter((f) => f.source.includes('new CronJob('))

  it('found the jobs, not just the directory', () => {
    expect(jobs.length).toBeGreaterThanOrEqual(11)
  })

  it.each(jobs.map((f) => [f.name, f.source]))('%s binds a job name', (name, src) => {
    // Without `job` on every line, the jobs are indistinguishable once their
    // output is interleaved in one stream.
    expect(src, `${name} has no logger.child({ job })`).toMatch(
      /logger\.child\(\{\s*job:\s*['"][a-z-]+['"]\s*\}\)/
    )
  })

  it('gives every job a distinct name', () => {
    const names = jobs
      .map((f) => f.source.match(/job:\s*['"]([a-z-]+)['"]/)?.[1])
      .filter((n): n is string => Boolean(n))
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('what a job actually emits', () => {
  let written: string[]

  beforeEach(() => {
    written = []
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('LOG_PRETTY', '')
    for (const level of ['warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation((line: unknown) => {
        written.push(String(line))
      })
    }
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('puts the job name and the tenant on the line as fields', () => {
    const log = logger.child({ job: 'recurring-invoices' })
    log.error('Recurring invoice failed', {
      organizationId: 'org-42',
      recurringInvoiceId: 'ri-7',
      err: new Error('boom'),
    })

    const entry = JSON.parse(written[0])
    expect(entry.job).toBe('recurring-invoices')
    expect(entry.organizationId).toBe('org-42')
    expect(entry.recurringInvoiceId).toBe('ri-7')
    expect(entry.level).toBe('error')
    expect(entry.msg).toBe('Recurring invoice failed')
  })

  it('keeps the error name, message and stack rather than stringifying it', () => {
    // `${error}` yields "Error: boom" and loses the stack, which is the part
    // worth having at 3am.
    const log = logger.child({ job: 'check-licenses' })
    log.error('License revalidation sweep failed', { err: new Error('upstream 503') })

    const entry = JSON.parse(written[0])
    expect(entry.err.name).toBe('Error')
    expect(entry.err.message).toBe('upstream 503')
    expect(entry.err.stack).toContain('upstream 503')
  })

  it('does not let one job’s bound context leak into another', () => {
    logger.child({ job: 'a' }).error('first')
    logger.child({ job: 'b' }).error('second')
    expect(JSON.parse(written[0]).job).toBe('a')
    expect(JSON.parse(written[1]).job).toBe('b')
  })
})

/**
 * Route handlers log through the logger too.
 *
 * Same argument as cron, plus one specific to routes: `requestLogger` binds the
 * `x-request-id` that `proxy.ts` puts on every request, which is what makes a
 * user's error reference resolvable to the line that explains it. A
 * `console.error` carries neither the id nor the tenant.
 */
describe('route handlers write no raw console output', () => {
  const routes: { rel: string; source: string }[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) walk(full)
      else if (entry === 'route.ts') {
        routes.push({
          rel: full
            .slice(API_DIR.length + 1)
            .split(sep)
            .join('/'),
          source: readFileSync(full, 'utf8'),
        })
      }
    }
  }
  walk(API_DIR)

  it('found the routes', () => {
    expect(routes.length).toBeGreaterThan(40)
  })

  it('none of them call console', () => {
    const offenders = routes
      .filter((r) => /console\.(log|info|warn|error|debug)\(/.test(r.source))
      .map((r) => r.rel)
    expect(
      offenders,
      'Use apiError(error, { fallback }) when returning a failure, or ' +
        'requestLogger()/logger when the response is fixed by a protocol.'
    ).toEqual([])
  })
})

/**
 * Nothing server-side writes to console.
 *
 * The wide sweep, so a new file cannot quietly reintroduce the wall of prose
 * this replaced. Scoped to server code: browser components legitimately use the
 * devtools console, and the exceptions below say which and why.
 */
describe('server-side code writes no raw console output', () => {
  const files = [...sourcesUnder(LIB_DIR, 'lib'), ...sourcesUnder(FEATURES_DIR, 'features')]

  it('found the files', () => {
    expect(files.length).toBeGreaterThan(300)
  })

  const offenders = files
    // `console[level]` as well as `console.error` -- the logger itself uses
    // bracket notation, and a gate that only knows dot access is one keystroke
    // from being evaded by accident.
    .filter((f) => /console\s*(\.\s*(log|info|warn|error|debug)|\[)/.test(f.source))
    .map((f) => f.rel)

  it('every remaining call site is a documented exception', () => {
    expect(
      offenders.filter((rel) => !(rel in CONSOLE_ALLOWED)),
      'Use logger.child({ component }) so the line carries fields rather than prose.'
    ).toEqual([])
  })

  it('keeps the exception list honest', () => {
    // An entry matching nothing is stale, and a stale list stops describing
    // the codebase.
    expect(
      Object.keys(CONSOLE_ALLOWED).filter((rel) => !offenders.includes(rel)),
      'CONSOLE_ALLOWED names a file that no longer calls console; delete it'
    ).toEqual([])
  })
})
