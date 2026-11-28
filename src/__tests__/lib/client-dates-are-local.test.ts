/**
 * A client component never derives a calendar date from UTC.
 *
 * `new Date().toISOString().split('T')[0]` is the UTC calendar date. In a
 * browser that is the wrong day for most of the world for part of every day:
 * east of UTC it reads as yesterday through the morning, west of it as
 * tomorrow through the evening. Sixteen call sites did this, and the ones that
 * mattered were financial -- the payment-date field defaulted that way, and
 * `ServicePageClient` built the date it wrote onto invoice records from it.
 *
 * ## Why this is a source check and not a unit test
 *
 * `toDateInputValue` has unit tests, and they do catch the old behaviour --
 * but only when the test runner is not on UTC. This machine is on
 * Asia/Calcutta, so they fail there as intended; CI sets no `TZ`, GitHub
 * runners are UTC, and in UTC the two expressions agree exactly. A unit test
 * that cannot fail in CI is not a guard, so the guard is here.
 *
 * Server code is not covered. Grouping a report by day needs the *workshop's*
 * timezone, which is not stored anywhere, and UTC is at least a consistent
 * choice until that decision is made. Recorded in
 * `docs/operations/known-limits.md`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(process.cwd(), 'src')

/** The UTC-calendar-date idioms, in the spellings actually used here. */
const UTC_DATE =
  /toISOString\(\)\s*\.\s*(?:split\(['"]T['"]\)\[0\]|slice\(0,\s*10\)|substring\(0,\s*10\))/

/**
 * Client files allowed to keep it, with the reason.
 *
 * A filename is not a date someone reads off a form. `WRMS Pro-backup-…zip`
 * being stamped in UTC is consistent for everyone and matches the name the
 * server gives the same archive.
 */
const ALLOWED: Record<string, string> = {
  'app/(authenticated)/settings/data/data-settings.tsx': 'download filename, not a form value',
}

function files(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__' || entry === 'node_modules' || entry === 'generated') continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...files(full))
    else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) out.push(full)
  }
  return out
}

const clientFiles: string[] = []
const offenders: string[] = []

for (const file of files(ROOT)) {
  const source = readFileSync(file, 'utf8')
  // The directive has to be the first statement, so this is not a substring
  // search over the whole file -- a mention in a comment must not count.
  if (!/^\s*(['"])use client\1/.test(source)) continue

  const relative = file
    .slice(ROOT.length + 1)
    .split('\\')
    .join('/')
  clientFiles.push(relative)

  if (!UTC_DATE.test(source)) continue
  if (relative in ALLOWED) continue
  offenders.push(relative)
}

describe('client components use local calendar dates', () => {
  it('found client components to check', () => {
    // Vacuity guard: if the directive check breaks, everything is skipped and
    // this reports a clean sweep over nothing.
    expect(clientFiles.length, 'almost no client components were scanned').toBeGreaterThan(100)
  })

  it('every allowed exception still exists', () => {
    // An exemption for a file that has moved is an exemption nobody is
    // reading, and it would silently cover a future file at the same path.
    for (const path of Object.keys(ALLOWED)) {
      expect(clientFiles, `${path} is exempted but is no longer a client component`).toContain(path)
    }
  })

  it('none of them builds a date from UTC', () => {
    expect(
      offenders,
      'toISOString() gives the UTC calendar date, which is the wrong day for ' +
        'most of the world for part of every day. Use toDateInputValue() or ' +
        `startOfDay() from @/lib/format:\n${offenders.join('\n')}`
    ).toEqual([])
  })
})
