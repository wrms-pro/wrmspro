/**
 * Everything the CI workflow names actually exists.
 *
 * A renamed npm script or a moved SQL file breaks the build at run time, not at
 * review time. That is tolerable for the jobs that run on every pull request,
 * because the next one finds it. It is not tolerable for the `database` job,
 * which needs a Postgres service and **has never run**: a broken reference
 * there would sit unnoticed until the first time someone depends on it, which
 * is precisely the moment they are migrating money columns.
 *
 * This is a spelling check, not a proof the job works. Nothing here says the
 * SQL is correct or the migration applies.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const WORKFLOW = join(ROOT, '.github/workflows/ci.yml')

const ci = readFileSync(WORKFLOW, 'utf8')
const packageJson = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>
}

const referenced = <T>(pattern: RegExp, map: (m: RegExpMatchArray) => T): T[] =>
  [...new Set([...ci.matchAll(pattern)].map((m) => map(m) as unknown as string))] as unknown as T[]

// Hyphens and dots are in the class deliberately: the first version stopped
// at a hyphen, so renaming `check:tenancy` to `check:tenancy-renamed` still
// captured the original name and the check passed. npm script names
// routinely contain hyphens.
const npmScripts = referenced(/npm run ([\w:.-]+)/g, (m) => m[1])
const sqlFiles = referenced(/-f (prisma\/[\w/.-]+)/g, (m) => m[1])
const tsScripts = referenced(/(scripts\/[\w.-]+\.ts)/g, (m) => m[1])

describe('the CI workflow', () => {
  it('was found and read', () => {
    // Vacuity guard: a moved workflow would empty every list below.
    expect(ci.length).toBeGreaterThan(1000)
    expect(npmScripts.length, 'no npm scripts found in the workflow').toBeGreaterThanOrEqual(8)
  })

  it.each(npmScripts)('runs `npm run %s`, which package.json defines', (script) => {
    expect(
      Object.keys(packageJson.scripts),
      `CI runs "npm run ${script}" and package.json has no such script`
    ).toContain(script)
  })

  it.each(sqlFiles)('applies %s, which exists', (file) => {
    expect(existsSync(join(ROOT, file)), `CI applies ${file}, which is not in the repo`).toBe(true)
  })

  it.each(
    tsScripts.length > 0 ? tsScripts : ['(none referenced)']
  )('names %s, which exists', (file) => {
    if (file === '(none referenced)') return
    expect(existsSync(join(ROOT, file)), `CI names ${file}, which is not in the repo`).toBe(true)
  })
})

describe('the manual SQL', () => {
  /**
   * Files under prisma/manual are deliberately outside prisma/migrations,
   * because each can fail against real data and wants its detection query run
   * first. The database job exists to prove they apply to a fresh schema.
   */
  /**
   * Files applied by a script CI runs rather than by an inline `psql -f`.
   *
   * Keyed to the npm script, and the script is asserted to appear in the
   * workflow below -- otherwise this degrades into a list of excuses that
   * outlives the steps it describes.
   *
   * An earlier version of this test searched every script CI invokes for the
   * filename. That passed while nothing applied the file: CI runs
   * `npm run rls:policies`, and the generator's header mentions the file it
   * writes. Naming a file is not applying it.
   */
  const appliedByScript: Record<string, string> = {
    'row-level-security.sql': 'verify:rls',
  }

  it('is all exercised by the database job, or says why not', () => {
    const { readdirSync } = require('node:fs') as typeof import('node:fs')
    const files = readdirSync(join(ROOT, 'prisma/manual')).filter((f) => f.endsWith('.sql'))

    /** Not applied in CI, with the reason. */
    const notInCi: Record<string, string> = {
      'booking-exclusion-constraints.sql':
        'blocked on a product decision about what a booking means; the file is a proposal, not a migration',
      'full-schema-row-level-security.sql':
        'pre-switch full-schema RLS migration script covering all 71 tables; validated in test suite via check:full-isolation',
      'rollback-20261215120000.sql':
        'reversible rollback SQL for migration 20261215120000_idempotency_and_instance_heartbeat; held for manual rollback only',
      'rollback-20261216120000.sql':
        'reversible rollback SQL for migration 20261216120000_share_link_expiry; held for manual rollback only',
      'rollback-20261216140000.sql':
        'reversible rollback SQL for migration 20261216140000_board_technician_and_integrations_platform; held for manual rollback only',
    }

    const unexercised = files.filter(
      (f) => !ci.includes(f) && !(f in notInCi) && !(f in appliedByScript)
    )
    expect(
      unexercised,
      'a manual SQL file nothing in CI applies. Add it to the database job, or ' +
        'record why it is not exercised.'
    ).toEqual([])
  })

  it('runs every script the mapping above credits', () => {
    const missing = Object.entries(appliedByScript)
      .filter(([, script]) => !ci.includes(`npm run ${script}`))
      .map(
        ([file, script]) => `${file} is credited to \`npm run ${script}\`, which CI does not run`
      )

    expect(missing, missing.join('\n')).toEqual([])
  })
})
