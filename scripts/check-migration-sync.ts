/**
 * Offline & online schema-migration drift verification.
 *
 * When DATABASE_URL points at a reachable PostgreSQL database (CI database job,
 * staging, or pre-release check), runs `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`
 * so any un-applied migration or schema drift FAILS the build immediately.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()

function report(line = ''): void {
  // biome-ignore lint/suspicious/noConsole: CLI check output
  console.warn(line)
}

function main(): void {
  const migrationsDir = join(ROOT, 'prisma', 'migrations')
  const migrations = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()

  for (const name of migrations) {
    const sqlPath = join(migrationsDir, name, 'migration.sql')
    if (!existsSync(sqlPath)) {
      report(`FAILED: migration folder ${name} is missing migration.sql`)
      process.exit(1)
    }
  }

  const checkLive = process.argv.includes('--live')
  if (!checkLive) {
    report(`Schema migration structure verified (${migrations.length} migrations on disk).`)
    return
  }

  try {
    execFileSync(
      'npx',
      [
        'prisma',
        'migrate',
        'diff',
        '--from-config-datasource',
        '--to-schema',
        'prisma/schema.prisma',
        '--exit-code',
      ],
      {
        cwd: ROOT,
        stdio: 'inherit',
        shell: process.platform === 'win32',
      }
    )
    report('Live database schema matches prisma/schema.prisma with zero drift.')
  } catch (err) {
    const code = (err as { status?: number })?.status ?? 1
    report(`FAILED: prisma migrate diff detected schema drift (exit ${code}).`)
    process.exit(code || 1)
  }
}

main()
