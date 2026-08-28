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
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { logger } from '@/lib/logger'

const CRON_DIR = join(process.cwd(), 'src/lib/cron')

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

  it.each(files.map((f) => [f.name, f.source]))('%s binds a job name', (name, src) => {
    // Without `job` on every line, the eleven jobs are indistinguishable once
    // their output is interleaved in one stream.
    expect(src, `${name} has no logger.child({ job })`).toMatch(
      /logger\.child\(\{\s*job:\s*['"][a-z-]+['"]\s*\}\)/
    )
  })

  it('gives every job a distinct name', () => {
    const names = files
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
