/**
 * The report SQL, checked as far as it can be without a database.
 *
 * `queryCustomerReport` and `queryCustomerRetentionReport` aggregate in
 * Postgres now instead of reading every customer into memory. Whether the SQL
 * *computes* the same figures is proved by `npm run verify:reports`, which
 * runs it and the walk it replaced against the same seeded rows — but that
 * needs a database, so it only runs in CI.
 *
 * These are the properties a machine with no database can still check, and
 * they are the two that would be silent failures rather than loud ones: a
 * query that is not scoped to the workshop, and one with no bound on what it
 * returns. Both look completely normal in review.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SOURCE = fs.readFileSync(
  path.join(process.cwd(), 'src/features/reports/Lib/reportQueries.ts'),
  'utf-8'
)

/**
 * The body of each `Prisma.sql` block in the file.
 *
 * Includes the reusable fragments — `EFFECTIVE_TOTAL` is one — which are not
 * queries and have nothing to be scoped by. `queryBlocks` below is what the
 * scoping and bounding assertions run against.
 */
function sqlBlocks(): string[] {
  const blocks: string[] = []
  const open = /Prisma\.sql`/g
  let match: RegExpExecArray | null
  while ((match = open.exec(SOURCE)) !== null) {
    const start = match.index + match[0].length
    // Backtick-matched rather than lazily regexed: the SQL contains `${}`
    // interpolations, and a non-greedy `[\s\S]*?` stops at the first one.
    let end = start
    while (end < SOURCE.length && SOURCE[end] !== '`') {
      if (SOURCE[end] === '\\') end++
      end++
    }
    blocks.push(SOURCE.slice(start, end))
  }
  return blocks
}

/** The blocks that are whole statements rather than reusable fragments. */
function queryBlocks(): string[] {
  return sqlBlocks().filter((sql) => sql.includes('FROM'))
}

describe('report SQL', () => {
  it('found the queries to check', () => {
    // Vacuity guard. If the extraction stops matching, every assertion below
    // passes against an empty list and this file becomes decoration.
    expect(queryBlocks().length).toBeGreaterThanOrEqual(2)
  })

  it('scopes every query to one organisation', () => {
    for (const sql of queryBlocks()) {
      // Not merely "mentions organizationId": the report joins three tables,
      // and selecting the column or joining on it is not filtering by it.
      expect(sql, `a report query with no organisation filter:\n${sql}`).toMatch(
        /"organizationId"\s*=\s*\$\{/
      )
    }
  })

  it('binds its parameters rather than interpolating them', () => {
    // `Prisma.sql` makes every `${}` a bound parameter, so this is true by
    // construction today. Asserted because the failure mode of losing it —
    // `$queryRawUnsafe` with a template string — is SQL injection on a
    // workshop id, and it would look almost identical in a diff.
    expect(SOURCE).not.toContain('$queryRawUnsafe')
    expect(SOURCE).not.toContain('$executeRawUnsafe')
  })

  it('bounds what it returns', () => {
    // Both of these exist to render a top-twenty table. Without a LIMIT the
    // grouped result is one row per customer, which is the memory problem the
    // rewrite was for, moved rather than fixed.
    const limited = queryBlocks().filter((sql) => /LIMIT\s+\$\{/.test(sql))
    expect(limited.length, 'a top-N report query with no LIMIT').toBeGreaterThanOrEqual(1)
  })

  it('reads the stored total the same way the billing history does', () => {
    // `effectiveTotal`: the total when one was set, otherwise the cost. Two
    // reports disagreeing with the invoice list about what a job was worth is
    // the kind of thing a workshop owner notices and cannot explain.
    const blocks = queryBlocks().filter((sql) => sql.includes('service_records'))
    expect(blocks.length).toBeGreaterThan(0)
    for (const sql of blocks) {
      expect(sql).toContain('EFFECTIVE_TOTAL')
    }
  })
})
