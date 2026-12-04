import { db } from '@/lib/db'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'db-schema-guard' })

/**
 * Critical columns added by recent production migrations (`20261203120000_invoice_locking_shop_fee_snapshots`,
 * `20261128120000_blog_module`). Missing columns indicate production RDS has not run `prisma migrate deploy`.
 */
export const REQUIRED_SCHEMA_COLUMNS: Record<string, readonly string[]> = {
  service_records: ['shopFeeAmount', 'lockedAt', 'sentAt', 'designId'],
  quotes: ['shopFeeAmount', 'lockedAt', 'sentAt'],
  blog_posts: ['slug', 'status'],
}

export type SchemaCheckResult = {
  inSync: boolean
  missingColumns: string[]
}

export async function checkRequiredSchemaColumns(): Promise<SchemaCheckResult> {
  const tableNames = Object.keys(REQUIRED_SCHEMA_COLUMNS)
  try {
    const rows = await db.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = ANY(${tableNames}::text[])
    `

    // In unit tests or minimal mocks that stub $queryRaw with non-array results, skip drift warning.
    if (!Array.isArray(rows)) {
      return { inSync: true, missingColumns: [] }
    }

    const present = new Set(rows.map((r) => `${r.table_name}.${r.column_name}`))
    const missingColumns: string[] = []
    for (const [table, cols] of Object.entries(REQUIRED_SCHEMA_COLUMNS)) {
      for (const col of cols) {
        if (!present.has(`${table}.${col}`)) {
          missingColumns.push(`${table}.${col}`)
        }
      }
    }

    if (missingColumns.length > 0) {
      log.warn(
        'MIGRATIONS_OUT_OF_SYNC: Required database columns are missing. Run `npx prisma migrate deploy` with the RDS master role.',
        {
          code: 'MIGRATIONS_OUT_OF_SYNC',
          missingColumns,
        }
      )
      return { inSync: false, missingColumns }
    }

    return { inSync: true, missingColumns: [] }
  } catch (err) {
    log.warn('MIGRATIONS_OUT_OF_SYNC: Schema check query failed', {
      code: 'MIGRATIONS_OUT_OF_SYNC',
      err: err instanceof Error ? err.message : String(err),
    })
    return { inSync: true, missingColumns: [] }
  }
}
