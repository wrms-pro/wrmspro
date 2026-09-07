/**
 * Invoice numbers move forward and are not reused.
 *
 * The counter used to be the trailing digits of the most recently *created*
 * record, plus one. That is not the highest number issued, and the two come
 * apart in ordinary use: `invoiceNumber` is editable, and a workshop that
 * corrects one invoice to a higher number sends the counter walking back over
 * numbers it has already used.
 */
import { describe, expect, it } from 'vitest'
import { nextNumberAfter } from '@/lib/document-numbers'

describe('nextNumberAfter', () => {
  it('continues from the highest number issued', () => {
    expect(nextNumberAfter(1042, 0)).toBe(1043)
  })

  it('starts at 1001 for a workshop that has issued none and set none', () => {
    expect(nextNumberAfter(0, 0)).toBe(1001)
  })

  it('honours a configured starting point', () => {
    expect(nextNumberAfter(0, 5000)).toBe(5000)
  })

  it('ignores a starting point the counter has already passed', () => {
    // Otherwise a setting left behind after the first invoice keeps re-issuing
    // the same number for every job that follows.
    expect(nextNumberAfter(7000, 5000)).toBe(7001)
  })

  it('uses the starting point while it is still ahead', () => {
    expect(nextNumberAfter(4000, 5000)).toBe(5000)
  })

  describe('the case the old counter got wrong', () => {
    // A workshop corrects one invoice to 9000. The next job created must not
    // be issued a number below that, whichever record happens to be newest.
    const highestIssued = 9000

    it('never re-issues a number below the highest', () => {
      expect(nextNumberAfter(highestIssued, 0)).toBe(9001)
    })

    it('is unaffected by a low configured start', () => {
      expect(nextNumberAfter(highestIssued, 1001)).toBe(9001)
    })
  })
})

describe('every path issues a number the same way', () => {
  /**
   * Eight of them: the work-order draft, createServiceRecord, converting a
   * quote, converting an inspection, the recurring-invoice action, the
   * recurring-invoice cron, and the two importers. Each derived its own until
   * these were consolidated, and they had drifted twice --
   * `workshop.invoiceStartNumber` was ignored by the quote and inspection
   * conversions, and `{month}` was substituted by two paths and left as
   * literal text by the rest.
   */
  const ROOT = process.cwd()

  it('no invoice or quote number is derived from the most recently created record', () => {
    const { readdirSync, readFileSync, statSync } = require('node:fs') as typeof import('node:fs')
    const { join } = require('node:path') as typeof import('node:path')

    const offenders: string[] = []
    let scanned = 0
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry)
        if (statSync(full).isDirectory()) {
          if (entry !== '__tests__' && entry !== 'generated') walk(full)
        } else if (entry.endsWith('.ts')) {
          scanned++
          const source = readFileSync(full, 'utf8')
          // The pair has to be in one query, not merely in one file. The
          // first version tested the whole file for both tokens and flagged
          // tireJobActions, which was reading the newest *quote* -- the same
          // bug, but not this one.
          for (const query of source.matchAll(/findFirst\(\{[\s\S]{0,220}?\}\)/g)) {
            const text = query[0]
            if (/(invoice|quote)Number\s*:\s*true/.test(text) && /createdAt: ['"]desc/.test(text)) {
              offenders.push(full.slice(ROOT.length + 1))
            }
          }
        }
      }
    }
    walk(join(ROOT, 'src'))

    expect(scanned, 'the sweep read almost nothing').toBeGreaterThan(400)
    expect(
      offenders,
      'a path is reading the newest record to find the highest invoice number. ' +
        'That is not the same thing -- invoiceNumber is editable. Use ' +
        'issueInvoiceNumber, or highestInvoiceNumber for a batch.'
    ).toEqual([])
  })

  it('the prefix resolver handles both variables, so no path needs its own', () => {
    const { readFileSync } = require('node:fs') as typeof import('node:fs')
    const { join } = require('node:path') as typeof import('node:path')
    const source = readFileSync(join(ROOT, 'src/lib/invoice-utils.ts'), 'utf8')
    expect(source).toContain('{year}')
    expect(source, 'two paths hand-rolled {month} because this did not do it').toContain('{month}')
  })
})
