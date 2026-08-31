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
 * makes the columns NOT NULL. Eight of the nine are now enforced, by
 * `20260831020000_require_organization_id`.
 *
 * The ninth is `audit_logs`, and it stays nullable on purpose. Its organization
 * relation is `onDelete: SetNull`, and a NOT NULL column that a foreign key
 * sets to NULL is accepted at DDL time and fails on the DELETE -- organisations
 * would have become undeletable. Authentication events have no organisation to
 * attribute either: a failed login is recorded precisely because the actor is
 * not established.
 *
 * So the question here has inverted. It used to be "does the script enforce
 * exactly what is still nullable?". Now it is: does the script enforce exactly
 * the eight the schema requires, and does it leave the one exception alone.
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

/**
 * The nine tables this script was written for.
 *
 * Fixed, and named rather than derived: forty models require organizationId
 * today, and most of them always did. These nine are the ones that allowed NULL
 * -- the oldest entities, each still carrying the `userId` that owned it before
 * organisations existed. Deriving the list from the schema would silently widen
 * it to every tenant-owned table and stop saying anything about this script.
 */
const LEGACY_NULLABLE_TABLES = [
  'app_settings',
  'audit_logs',
  'custom_field_definitions',
  'customers',
  'inventory_parts',
  'quotes',
  'reminders',
  'service_records',
  'vehicles',
]

/** Of those nine, the ones the schema now requires. */
function requiredTenantTables(): string[] {
  const found: string[] = []
  for (const [, model, body] of SCHEMA.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    if (!/^\s*organizationId\s+String(?!\?)/m.test(body)) continue
    const table = body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model
    if (LEGACY_NULLABLE_TABLES.includes(table)) found.push(table)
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
  const required = requiredTenantTables()

  it('found both sets of columns', () => {
    // Vacuity guard: a schema move would otherwise empty these and every
    // comparison below would pass against nothing.
    expect(LEGACY_NULLABLE_TABLES.length, 'the historical list was edited').toBe(9)
    expect(required.length, 'no required tenant columns found').toBe(8)
    expect(nullable.length, 'no nullable tenant columns found').toBeGreaterThan(0)
  })

  it('enforces exactly the columns the schema requires', () => {
    expect(
      enforced,
      'The script and the schema disagree about which tenant columns are ' +
        'required. A column made NOT NULL in one and not the other is how a ' +
        'maintenance window ends in a failed ALTER.'
    ).toEqual(required)
  })

  it('leaves audit_logs out of the enforcement', () => {
    // Not a stylistic exemption. `ALTER TABLE audit_logs ALTER COLUMN
    // "organizationId" SET NOT NULL` succeeds, and then every DELETE of an
    // organisation fails with a not-null violation naming a table nobody
    // touched. Proven against Postgres before this line was written.
    expect(enforced, 'audit_logs must not be enforced').not.toContain('audit_logs')
    expect(nullable, 'audit_logs must stay nullable').toContain('audit_logs')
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
