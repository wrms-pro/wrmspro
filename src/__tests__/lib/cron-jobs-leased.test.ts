/**
 * Every scheduled job takes a lease before it runs.
 *
 * A job added without one fires on every instance, which is the duplication
 * risk R3 describes: duplicate customer emails, duplicate SMS, duplicate
 * recurring invoices. The failure is invisible on one container and appears
 * only when someone scales to two, which is the worst time to find it.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withoutComments } from '../helpers/strip-comments'

const CRON_DIR = join(process.cwd(), 'src/lib/cron')

// Comments stripped: this gate counts CronJob registrations against
// withJobLease calls, so a comment mentioning either skews the count -- and in
// the direction that makes an unleased job look leased.
const files = readdirSync(CRON_DIR)
  .filter((f) => f.endsWith('.ts'))
  .map((name) => ({
    name,
    source: withoutComments(readFileSync(join(CRON_DIR, name), 'utf8')),
  }))

const scheduled = files.filter(({ source }) => source.includes('new CronJob('))

describe('scheduled jobs', () => {
  it('found them', () => {
    // Vacuity guard: a move would otherwise report a clean sweep.
    expect(scheduled.length).toBeGreaterThanOrEqual(11)
  })

  it.each(scheduled.map((f) => [f.name, f.source]))('%s leases before it runs', (name, source) => {
    const ticks = (source.match(/new CronJob\(/g) ?? []).length
    const leases = (source.match(/withJobLease\(/g) ?? []).length
    expect(
      leases,
      `${name} registers ${ticks} scheduled tick(s) but takes ${leases} lease(s). ` +
        'An unleased job runs once per instance.'
    ).toBe(ticks)
  })

  it('gives every job its own lease name', () => {
    // Two jobs sharing a name block each other: the daily webhook cleanup would
    // never run while the per-minute delivery processor held the lease. Both
    // ticks in webhook-deliveries.ts had the same name when this was written.
    const names = files.flatMap(({ source }) =>
      // Whitespace-tolerant: the formatter breaks a long call across lines,
      // and a pattern requiring the quote immediately after the paren stops
      // seeing that job -- reporting a missing lease where the lease is fine.
      [...source.matchAll(/withJobLease\(\s*'([a-z-]+)'/g)].map((m) => m[1])
    )
    expect(names.length).toBeGreaterThanOrEqual(12)
    expect(new Set(names).size, `duplicate lease names: ${names.join(', ')}`).toBe(names.length)
  })

  it('takes the lease outside the job body, not inside its try', () => {
    // Inside the try, a job that throws before reaching the lease would run
    // unleased. The wrapper has to be the outermost thing in the tick.
    for (const { name, source } of scheduled) {
      const tick = source.indexOf('new CronJob(')
      const lease = source.indexOf('withJobLease(', tick)
      const firstTry = source.indexOf('try {', tick)
      if (firstTry === -1) continue
      expect(lease, `${name} enters a try before taking its lease`).toBeLessThan(firstTry)
    }
  })
})
