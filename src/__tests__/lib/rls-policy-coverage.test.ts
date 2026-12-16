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
function directTenantTables(): string[] {
  const found: string[] = []
  for (const [, model, body] of SCHEMA.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    if (!/^\s*organizationId\s+String\??/m.test(body)) continue
    found.push(body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model)
  }
  return found.sort()
}

const policed = [...SQL.matchAll(/CREATE POLICY "(\w+)_tenant_isolation"/g)].map((m) => m[1]).sort()

describe('RLS policy coverage (98/98 tables)', () => {
  const directTables = directTenantTables()

  it('found all direct tenant tables in prisma schema', () => {
    // 69 Prisma models carrying organizationId (65 direct + 4 circular/platform)
    expect(directTables.length).toBe(69)
  })

  it('policies all 98 tenant tables without omissions', () => {
    expect(policed).toHaveLength(98)
    // Every direct table (including the 3 circular-fallback tables and audit_logs) is policed
    for (const t of directTables) {
      expect(policed).toContain(t)
    }
  })

  it('includes policies for all 29 cascade child tables', () => {
    const cascadeExpected = [
      'ai_chat_messages',
      'ai_generated_messages',
      'blog_tags_on_posts',
      'custom_field_values',
      'fuel_logs',
      'inspection_items',
      'inspection_template_items',
      'inspection_template_sections',
      'integration_links',
      'integration_logs',
      'labor_preset_items',
      'labor_preset_parts',
      'notes',
      'payments',
      'price_list_items',
      'purchase_order_lines',
      'quote_attachments',
      'quote_labor',
      'quote_parts',
      'recurring_invoices',
      'recurring_labor',
      'recurring_parts',
      'service_attachments',
      'service_labor',
      'service_parts',
      'stored_images',
      'tire_measurements',
      'vehicle_findings',
      'webhook_deliveries',
    ]
    expect(cascadeExpected).toHaveLength(29)
    for (const child of cascadeExpected) {
      expect(policed).toContain(child)
    }
  })

  it('explains why circular tables require credential fallbacks', () => {
    expect(RAW_SQL).toContain('organization_members')
    expect(RAW_SQL).toContain('team_invitations')
    expect(RAW_SQL).toContain('customer_sessions')
    expect(RAW_SQL).toMatch(/circular/)
  })

  it('forces the policies on the table owner too (98 enabled, 98 forced)', () => {
    const enabled = SQL.match(/^[^-].*ENABLE ROW LEVEL SECURITY;$/gm) ?? []
    const forced = SQL.match(/^[^-].*FORCE ROW LEVEL SECURITY;$/gm) ?? []
    expect(enabled).toHaveLength(98)
    expect(forced).toHaveLength(98)
    expect(policed).toHaveLength(98)
  })

  it('warns that the current connection role bypasses it entirely', () => {
    expect(RAW_SQL).toMatch(/superuser/)
    expect(RAW_SQL).toMatch(/Applying this file alone protects nothing/)
  })

  it('fails closed when no organisation is set', () => {
    expect(SQL).toMatch(/current_setting\(\s*'app\.current_organization', true\)/)
  })

  it('is not in prisma/migrations', () => {
    expect(() =>
      readFileSync(join(process.cwd(), 'prisma', 'migrations', 'row-level-security.sql'))
    ).toThrow()
  })
})
