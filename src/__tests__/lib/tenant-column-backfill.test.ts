/**
 * The backfill script covers exactly the columns that still allow NULL.
 *
 * Nine models let `organizationId` be NULL: the oldest entities, each still
 * carrying the `userId` that owned it before organisations existed. A nullable
 * tenant column means the database cannot enforce what 745 query filters are
 * trying to, and it is what blocks row-level security -- a policy comparing
 * organizationId to a session variable has nothing to compare against NULL.
 *
 * `prisma/manual/backfill-organization-id.sql` attributes those rows and then
 * makes the columns NOT NULL. This asserts the two agree: a model made NOT NULL
 * in the schema should drop out of the script, and a new nullable one should be
 * added to it. Otherwise the script quietly stops describing the schema, and
 * the first anyone knows is a failed ALTER in a maintenance window.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SCHEMA = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8')
const SQL = readFileSync(
  join(process.cwd(), 'prisma', 'manual', 'backfill-organization-id.sql'),
  'utf8'
)

/** Statements the file would actually run, with the commentary stripped. */
const executable = SQL.split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n')

/** Tables whose organizationId is still nullable, by their mapped name. */
function nullableTenantTables(): string[] {
  const found: string[] = []
  for (const [, model, body] of SCHEMA.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    if (!/^\s*organizationId\s+String\?/m.test(body)) continue
    found.push(body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model)
  }
  return found.sort()
}

const enforced = [
  ...executable.matchAll(/ALTER TABLE (\w+)\s+ALTER COLUMN "organizationId" SET NOT NULL/g),
]
  .map((m) => m[1])
  .sort()

describe('tenant column backfill', () => {
  const nullable = nullableTenantTables()

  it('found the nullable columns', () => {
    // Vacuity guard. If this hits zero the migration is done, and this test
    // should be deleted along with the script rather than left passing.
    expect(nullable.length).toBeGreaterThan(0)
  })

  it('enforces exactly the columns that are still nullable', () => {
    expect(enforced).toEqual(nullable)
  })

  it('backfills before it enforces', () => {
    // SET NOT NULL on a column with NULLs fails, and a deploy is the wrong
    // place to learn that some rows cannot be attributed.
    expect(executable.indexOf('UPDATE customers')).toBeLessThan(executable.indexOf('SET NOT NULL'))
  })

  it('derives from a parent before falling back to the owning user', () => {
    // A vehicle's organisation should come from its customer where there is
    // one. Guessing from the user is the fallback, not the first move --
    // attaching an orphan to the wrong workshop is a tenancy breach.
    const fromCustomer = executable.indexOf('UPDATE vehicles v\n   SET "organizationId" = c.')
    const fromUser = executable.indexOf('UPDATE vehicles v\n   SET "organizationId" = s.')
    expect(fromCustomer).toBeGreaterThan(-1)
    expect(fromUser).toBeGreaterThan(-1)
    expect(fromCustomer).toBeLessThan(fromUser)
  })

  it('only attributes rows whose owner belongs to one organisation', () => {
    // A multi-org user's orphan cannot be placed this way, and the script must
    // leave it rather than pick one.
    expect(executable).toMatch(/HAVING COUNT\(\*\) = 1/)
  })

  it('is not in prisma/migrations, so it cannot run unattended', () => {
    // It has three stages and the third fails if the first left anything.
    expect(SQL).toContain('NOT IN prisma/migrations')
    expect(SQL).toMatch(/STAGE 0/)
    expect(SQL).toMatch(/STAGE 3/)
  })
})
