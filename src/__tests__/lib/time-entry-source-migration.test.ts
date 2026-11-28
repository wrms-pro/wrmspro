/**
 * The Timesheets migration stays additive and keeps its constraints.
 *
 * Like the one-open-clock index, the source check and the adjuster foreign key
 * live only in SQL -- Prisma's schema language cannot express the CHECK, and
 * `prisma migrate diff` does not look at it. So the file is read directly.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const migration = readFileSync(
  'prisma/migrations/20260925120000_time_entry_source_and_adjuster/migration.sql',
  'utf8'
)
const schema = readFileSync('prisma/schema.prisma', 'utf8')

describe('time entry source and adjuster migration', () => {
  it('only adds columns, and existing rows default to the browser source', () => {
    // Statements only: the comments talk about rolling back by dropping, and
    // a foreign key's ON UPDATE / ON DELETE clauses are not data changes.
    const statements = migration
      .replace(/--.*$/gm, '')
      .replace(/ON (UPDATE|DELETE) (CASCADE|SET NULL)/g, '')
    expect(statements).not.toMatch(/\bDROP\b|\bALTER COLUMN\b|\bUPDATE\b|\bDELETE\b|\bTRUNCATE\b/i)
    expect(migration).toMatch(/ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'web'/)
    for (const column of ['adjustedById', 'adjustedByName', 'adjustedAt']) {
      expect(migration).toContain(`ADD COLUMN IF NOT EXISTS "${column}"`)
    }
  })

  it('holds source to the three values the app labels', () => {
    expect(migration).toMatch(/CHECK \("source" IN \('web', 'app', 'manual'\)\)/)
  })

  it('keeps the record of a correction when its author is deleted', () => {
    expect(migration).toMatch(/"adjustedById"\) REFERENCES "users"\("id"\) ON DELETE SET NULL/)
    expect(schema).toMatch(
      /adjustedBy\s+User\?\s+@relation\("TimeEntryAdjustedBy"[^)]*onDelete: SetNull\)/
    )
  })
})
