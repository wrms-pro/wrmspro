/**
 * A test that asserts a failure must assert which failure.
 *
 * `expect(result.success).toBe(false)` is satisfied by the refusal a test is
 * named after, and equally by a TypeError, a missing mock export, a schema
 * change, or a thrown string. The distinction is not academic: seven test files
 * mocked `@/lib/audit` with `logAudit` alone, `withAuth` gained a call to
 * `logAuditAfterResponse`, and every affected test kept passing -- the crash
 * produced `success: false`, which was all they checked. Among them were
 * "returns error when targeting another org's customer" and its vehicle
 * equivalent, so cross-tenant isolation was being asserted by a test that a
 * crash satisfied.
 *
 * A reason can be many things -- the error text, the code, a mock that must not
 * have been called, a follow-up state assertion. What it cannot be is nothing.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withoutComments } from '../helpers/strip-comments'

const TESTS = join(process.cwd(), 'src/__tests__')

/** `expect(result.success).toBe(false)` and its common spellings. */
const FAILURE_ASSERT = /expect\(\s*(?:result|res|outcome|r)\??\.success\s*\)\.toBe\(false\)/

/**
 * Anything that pins down *which* failure: the message, the category, a write
 * that must not have happened, or the state the failure path should have left.
 */
const GIVES_A_REASON =
  /\.error\b|\.code\b|toThrow|toHaveBeenCalledWith|not\.toHaveBeenCalled|toMatch\(|toContain\(|toEqual\(/

function testFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) testFiles(full, out)
    else if (entry.endsWith('.test.ts') || entry.endsWith('.test.tsx')) out.push(full)
  }
  return out
}

type Weak = { file: string; line: number }

function weakAssertions(): { total: number; weak: Weak[] } {
  const weak: Weak[] = []
  let total = 0

  for (const full of testFiles(TESTS)) {
    const rel = full
      .slice(TESTS.length + 1)
      .split(sep)
      .join('/')
    const lines = withoutComments(readFileSync(full, 'utf8')).split('\n')
    lines.forEach((line, i) => {
      if (!FAILURE_ASSERT.test(line)) return
      total++
      // Only the enclosing it() block. A fixed line window reaches into the
      // neighbouring test, and an assertion belonging to the test *above* was
      // enough to satisfy this one -- proved by planting a weak negative and
      // watching the gate stay green.
      const isBoundary = (l: string) => /^\s*(it|test|describe)[.(]/.test(l)
      let from = i
      while (from > 0 && !isBoundary(lines[from])) from--
      let to = i + 1
      while (to < lines.length && !isBoundary(lines[to])) to++
      const block = lines.slice(from, to).join('\n')
      if (!GIVES_A_REASON.test(block)) weak.push({ file: rel, line: i + 1 })
    })
  }
  return { total, weak }
}

describe('failure assertions', () => {
  const { total, weak } = weakAssertions()

  it('found them', () => {
    // Vacuity guard: if this hits zero the sweep has broken, not the suite.
    expect(total).toBeGreaterThan(50)
  })

  it('every one says which failure it expects', () => {
    expect(
      weak.map((w) => `${w.file}:${w.line}`),
      'This asserts a call failed without asserting why, so it passes on any ' +
        'crash on the way to the refusal. Add the error text, the code, or a ' +
        'check that the side effect did not happen.'
    ).toEqual([])
  })
})
