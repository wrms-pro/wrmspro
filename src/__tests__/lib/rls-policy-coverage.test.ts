/**
 * The RLS policy file covers every tenant table, and says why it is not a
 * migration.
 *
 * The important content of that file is not the policies. It is the warning
 * above them: the application connects as `WRMS Pro`, which owns every table
 * and is a superuser. Postgres exempts the owner from RLS unless FORCE is set,
 * and exempts a superuser even with it. Applying the policies without changing
 * the connection role produces a database that shows policies in `\d+` and
 * enforces none of them -- false confidence, which is worse than no policies at
 * all.
 *
 * CI proves the policies work, against a role created for the purpose. That is
 * the first demonstration of tenant isolation at the database level in this
 * repository; the seven files under __tests__/multitenancy assert that
 * organizationId reaches the where clause and cannot observe whether the
 * database would honour it if a query forgot.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withoutSqlComments } from '../helpers/strip-comments'

const SCHEMA = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8')
const RAW_SQL = readFileSync(
  join(process.cwd(), 'prisma', 'manual', 'row-level-security.sql'),
  'utf8'
)

// The header explains FORCE, ENABLE and the policy naming at length, so
// counting statements means reading past it.
const SQL = withoutSqlComments(RAW_SQL)

/** Tables carrying organizationId, by mapped name. */
function tenantTables(): string[] {
  const found: string[] = []
  for (const [, model, body] of SCHEMA.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    if (!/^\s*organizationId\s+String\??/m.test(body)) continue
    found.push(body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model)
  }
  return found.sort()
}

const policed = [...SQL.matchAll(/CREATE POLICY "(\w+)_tenant_isolation"/g)].map((m) => m[1]).sort()

/**
 * The tables deliberately left unpoliced, read from the generator rather than
 * repeated here.
 *
 * A second copy of this list is a second thing to keep in step, and the failure
 * is silent in the worse direction: a table excluded in the generator but not
 * here reads as a missing policy, while one excluded here but not there reads
 * as nothing at all. Reading the generator's own list means the two cannot
 * disagree, and every entry carries the reason it was excluded.
 */
function excludedTables(): string[] {
  const generator = readFileSync(join(process.cwd(), 'scripts', 'generate-rls-policies.ts'), 'utf8')
  const block = generator.match(/const EXCLUDED: Record<string, string> = \{(.*?)\n\}/s)
  if (!block) throw new Error('EXCLUDED not found in generate-rls-policies.ts')
  return Array.from(block[1].matchAll(/^ {2}(\w+):/gm), (m) => m[1])
}

const EXCLUDED = excludedTables()

describe('RLS policy coverage', () => {
  const tables = tenantTables()

  it('found the tenant tables', () => {
    expect(tables.length).toBeGreaterThan(35)
  })

  it('policies exactly the tenant tables, minus the documented exclusions', () => {
    expect(policed).toEqual(tables.filter((t) => !EXCLUDED.includes(t)))
  })

  it('does not exclude a table that no longer carries organizationId', () => {
    // A stale exclusion is an unpoliced table nobody is looking at.
    expect(EXCLUDED.filter((t) => !tables.includes(t))).toEqual([])
  })

  it('explains why organization_members is excluded', () => {
    // Circular: membership is what establishes which organisation the session
    // may act for, so a policy keyed on that setting makes it unreadable.
    expect(RAW_SQL).toContain('organization_members')
    expect(RAW_SQL).toMatch(/circular/)
  })

  it('forces the policies on the table owner too', () => {
    // ENABLE alone leaves the owner exempt, which is the single easiest way to
    // ship RLS that does nothing.
    // Counting statements, not mentions: the header explains both, and a
    // test that greps the prose is measuring its own explanation. Anchoring
    // to a line that does not start with a comment marker does that.
    const enabled = SQL.match(/^[^-].*ENABLE ROW LEVEL SECURITY;$/gm) ?? []
    const forced = SQL.match(/^[^-].*FORCE ROW LEVEL SECURITY;$/gm) ?? []
    expect(enabled).toHaveLength(policed.length)
    expect(forced).toHaveLength(enabled.length)
  })

  it('warns that the current connection role bypasses it entirely', () => {
    expect(RAW_SQL).toMatch(/superuser/)
    expect(RAW_SQL).toMatch(/Applying this file alone protects nothing/)
  })

  it('fails closed when no organisation is set', () => {
    // current_setting(..., true) yields NULL, and `column = NULL` is not true.
    expect(SQL).toMatch(/current_setting\(\s*'app\.current_organization', true\)/)
  })

  it('is not in prisma/migrations', () => {
    // Applying it before the role change and the SET LOCAL plumbing would make
    // the application return nothing at all.
    expect(() =>
      readFileSync(join(process.cwd(), 'prisma', 'migrations', 'row-level-security.sql'))
    ).toThrow()
  })
})
