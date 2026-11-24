/**
 * The AI writes SQL and the database runs it. This is the sharpest edge here.
 *
 * `run_sql_query` hands a model's output to Postgres against a multi-tenant
 * database. It is well built -- an allowlist of tables, a denylist of
 * keywords, temporary views that shadow every allowed table pre-filtered by
 * organisation, and a READ ONLY transaction -- and it had no tests at all.
 *
 * ## The invariant that matters most
 *
 * Isolation rests on every table the validator allows also having a temporary
 * view that filters it by organisation. `search_path` puts `pg_temp` first, so
 * an unqualified name resolves to the view rather than the table.
 *
 * Add a table to `ALLOWED_TABLES` and forget the view, and that one line
 * exposes every tenant's rows to any workshop that can ask the assistant a
 * question. Nothing enforced that pairing; the two lists simply happened to
 * agree. They are checked against each other here.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateSql } from '@/features/ai/tools/workshop-tools'

const SOURCE = readFileSync(join(process.cwd(), 'src/features/ai/tools/workshop-tools.ts'), 'utf8')

function namesIn(pattern: RegExp): Set<string> {
  const block = pattern.exec(SOURCE)
  return new Set(block ? Array.from(block[1].matchAll(/'([a-z_]+)'/g), (m) => m[1]) : [])
}

const allowedTables = namesIn(/const ALLOWED_TABLES = \[([\s\S]*?)\] as const/)

const viewedTables = new Set<string>([
  ...[
    'orgDirectTables',
    'vehicleChildren',
    'serviceChildren',
    'quoteChildren',
    'recurringChildren',
  ].flatMap((name) => [...namesIn(new RegExp(`${name}\\s*=\\s*\\[([\\s\\S]*?)\\]`))]),
  ...Array.from(SOURCE.matchAll(/CREATE OR REPLACE TEMPORARY VIEW "([a-z_]+)"/g), (m) => m[1]),
])

describe('every allowed table is filtered by organisation', () => {
  it('found both lists', () => {
    // Vacuity guard: if either pattern stops matching, the comparison below is
    // between two empty sets and reports perfect agreement.
    expect(allowedTables.size, 'ALLOWED_TABLES not found').toBeGreaterThan(20)
    expect(viewedTables.size, 'no temporary views found').toBeGreaterThan(20)
  })

  it('has a temporary view for every table the validator allows', () => {
    const unscoped = [...allowedTables].filter((table) => !viewedTables.has(table)).sort()
    expect(
      unscoped,
      'these tables can be queried but are not filtered by organisation, so the ' +
        `query reads every tenant's rows:\n${unscoped.join('\n')}`
    ).toEqual([])
  })

  it('does not build views for tables nothing may query', () => {
    // The other direction is only untidiness, but a view without an allowlist
    // entry usually means a rename landed in one list and not the other.
    const unused = [...viewedTables].filter((table) => !allowedTables.has(table)).sort()
    expect(unused, `views built for tables no query may name: ${unused.join(', ')}`).toEqual([])
  })
})

describe('validateSql refuses', () => {
  const REFUSED: Array<[string, string]> = [
    ['anything that is not a SELECT', 'UPDATE customers SET name = %27x%27'],
    ['a second statement', 'SELECT 1; DROP TABLE customers'],
    ['a line comment', 'SELECT * FROM customers -- and more'],
    ['a block comment', 'SELECT * FROM customers /* hidden */'],
    ['a table nobody allowed', 'SELECT * FROM organization_members'],
    ['the users table', 'SELECT * FROM users'],
    ['a system catalog', 'SELECT * FROM information_schema.tables'],
    ['a file read', 'SELECT pg_read_file(%27/etc/passwd%27)'],
    ['a settings read', 'SELECT current_setting(%27is_superuser%27)'],
    ['a write disguised in a subquery', 'SELECT * FROM (DELETE FROM customers RETURNING *) x'],
    // The comma join: the scan used to look at the first name only.
    ['a second table in a comma join', 'SELECT s.token FROM vehicles v, sessions s'],
    [
      'a second table in a comma join, aliased with AS',
      'SELECT * FROM vehicles AS v, app_settings AS a',
    ],
    ['a third table in a comma join', 'SELECT * FROM vehicles v, customers c, "user" u'],
    // Dynamic SQL through a function, with the table name built at runtime.
    ['table_to_xml', "SELECT table_to_xml('pub' || 'lic.sessions', true, false, '')"],
    [
      'query_to_xml_and_xmlschema',
      "SELECT query_to_xml_and_xmlschema('select 1', true, false, '')",
    ],
    ['a regclass cast', "SELECT ('pub' || 'lic.sessions')::regclass"],
    ['pg_sleep', 'SELECT pg_sleep(30)'],
  ]

  it.each(REFUSED)('%s', (_label, sql) => {
    expect(validateSql(sql.replaceAll('%27', "'")).valid, `${sql} was allowed`).toBe(false)
  })

  /**
   * Schema qualification is the bypass this design most depends on refusing.
   * The temporary views shadow *unqualified* names only: `public.customers`
   * reaches the real table and every tenant in it. Each spelling is listed
   * separately because they are caught by different rules -- the plain ones by
   * the schema check, the quoted ones by the table allowlist, which sees
   * `"public"` as the table name.
   */
  const QUALIFIED = [
    'SELECT * FROM public.customers',
    'SELECT * FROM "public"."customers"',
    'SELECT * FROM "public".customers',
    'SELECT * FROM public."customers"',
    'SELECT * FROM PUBLIC.customers',
    'SELECT * FROM "PUBLIC".customers',
    'SELECT * FROM pg_temp.customers',
    'SELECT * FROM "pg_temp".customers',
    // Quoted schema, unquoted table: neither the `public.` check nor the
    // `"a"."b"` check saw this one.
    'SELECT s.token FROM vehicles v, "public".sessions s',
    'SELECT * FROM vehicles v JOIN "public".sessions s ON true',
  ]

  it.each(QUALIFIED)('a schema-qualified name: %s', (sql) => {
    expect(validateSql(sql).valid, `${sql} was allowed and would read every tenant`).toBe(false)
  })
})

describe('validateSql allows', () => {
  const ALLOWED = [
    'SELECT * FROM customers',
    'SELECT name, email FROM customers WHERE name IS NOT NULL',
    'SELECT v.make, v.model FROM vehicles v JOIN customers c ON v."customerId" = c.id',
    'SELECT COUNT(*) FROM service_records WHERE status = %27completed%27',
    'SELECT SUM("totalAmount") FROM service_records',
  ]

  it.each(ALLOWED)('%s', (sql) => {
    const result = validateSql(sql.replaceAll('%27', "'"))
    expect(result.valid, `refused with: ${result.error}`).toBe(true)
  })
})
