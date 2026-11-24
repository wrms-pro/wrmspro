/**
 * Nothing here claims a certification the product does not hold.
 *
 * ISO 27001, SOC 2 and PCI DSS are audited processes with a scope, a risk
 * assessment, a statement of applicability and an assessor. Implementing one
 * control named by a standard is not conformance with it, and a file citing a
 * control number reads to most people as a claim that it is.
 *
 * One such reference existed -- the audit-log retention job cited ISO 27002
 * A.8.15 with no such caveat. It now says where the number came from and that
 * having the job is not conformance.
 *
 * This is a repository check, not a legal one. It cannot tell a careful
 * citation from a careless one, so it insists that any mention of a standard
 * sits next to a disclaimer.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()

/** Certifications and regimes that are audited, not implemented. */
const STANDARDS = /\bISO[ -]?2700[0-9]|\bSOC ?2\b|\bPCI[ -]?DSS\b|\bHIPAA\b/i

/**
 * Wording that makes clear the mention is not a claim of conformance.
 *
 * Two shapes qualify. One disclaims directly -- "having this is not
 * conformance". The other puts the obligation on somebody else, which the
 * terms page does: "you are responsible for compliance with PCI-DSS" is the
 * opposite of claiming it.
 */
const DISCLAIMED =
  /not conformance|does not (?:mean|imply|claim)|is not certif|no such (?:audit|certification)|not a claim|(?:you are|customer is) responsible for compliance/i

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.next' || entry === '.git') continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full))
    else if (/\.(ts|tsx|md)$/.test(entry)) out.push(full)
  }
  return out
}

const files = sourceFiles(join(ROOT, 'src')).concat(sourceFiles(join(ROOT, 'docs')))

describe('compliance claims', () => {
  it('found files to check', () => {
    // Vacuity guard: a moved directory would report a clean sweep.
    expect(files.length, 'almost nothing was scanned').toBeGreaterThan(500)
  })

  it('every mention of a certification carries a disclaimer', () => {
    const claims: string[] = []
    for (const file of files) {
      if (file.includes(`__tests__`)) continue
      // Whitespace collapsed first: JSX wraps prose across lines, so the
      // terms page has a line break in the middle of "You are responsible
      // for compliance with PCI-DSS" and a pattern with literal spaces
      // misses it.
      const source = readFileSync(file, 'utf8').replace(/\s+/g, ' ')
      if (!STANDARDS.test(source)) continue
      if (DISCLAIMED.test(source)) continue
      claims.push(
        file
          .slice(ROOT.length + 1)
          .split('\\')
          .join('/')
      )
    }
    expect(
      claims,
      'a certification is an audited process, not a control someone implemented. ' +
        'Either say plainly that the mention is not a claim of conformance, or ' +
        'remove it:\n' +
        claims.join('\n')
    ).toEqual([])
  })
})
