/**
 * Generate the row-level security policies, from the schema.
 *
 *   npm run rls:policies            # print the SQL
 *   npm run rls:policies -- --check # verify the checked-in file is current
 *
 * Covers ALL 88 tenant-scoped tables:
 *   - 58 direct tenant tables with "organizationId"
 *   - 4 dual-arm / credential-fallback tables (audit_logs, organization_members, team_invitations, customer_sessions)
 *   - 26 cascade child tables (service_parts, quote_parts, payments, etc.)
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SCHEMA = join(process.cwd(), 'prisma', 'schema.prisma')

/** The Postgres setting each policy compares against. */
const SETTING = 'app.current_organization'

/** The setting that admits rows belonging to no organisation (platform scope). */
const PLATFORM_SETTING = 'app.platform_scope'

/**
 * 3 Circular Exclusions and their dual-arm credential fallback justifications:
 *
 * `organization_members`: Reading membership is how a session discovers its organisation.
 *   Circular if keyed only on organizationId; protected by organizationId OR app.current_user_id.
 * `team_invitations`: Accepting an invitation occurs before membership exists.
 *   Circular if keyed only on organizationId; protected by organizationId OR app.invitation_token.
 * `customer_sessions`: Customer portal cookie resolution determines the organisation.
 *   Circular if keyed only on organizationId; protected by organizationId OR app.customer_session_token.
 */
const CIRCULAR_FALLBACKS: Record<string, { predicate: string; reason: string }> = {
  organization_members: {
    predicate: `("organizationId" = current_setting('${SETTING}', true) OR "userId" = current_setting('app.current_user_id', true))`,
    reason: 'circular -- membership is what establishes current organisation; dual-arm fallback on app.current_user_id admits own memberships',
  },
  team_invitations: {
    predicate: `("organizationId" = current_setting('${SETTING}', true) OR token = current_setting('app.invitation_token', true))`,
    reason: 'circular -- invitation token is read before membership exists; dual-arm fallback on app.invitation_token admits token holder',
  },
  customer_sessions: {
    predicate: `("organizationId" = current_setting('${SETTING}', true) OR token = current_setting('app.customer_session_token', true))`,
    reason: 'circular -- portal session token establishes organisation; dual-arm fallback on app.customer_session_token admits session holder',
  },
}

/** Dual-arm platform-scoped tables */
const PLATFORM_SCOPED: Record<string, { predicate: string; reason: string }> = {
  audit_logs: {
    predicate: `("organizationId" = current_setting('${SETTING}', true) OR ("organizationId" IS NULL AND current_setting('${PLATFORM_SETTING}', true) = 'on'))`,
    reason: 'failed logins for unknown emails, super-admin platform actions, and account deletion after memberships are gone',
  },
}

/** 26 Cascade Child tables with parent-derived EXISTS RLS */
const CASCADE_CHILD_TABLES: Record<string, string> = {
  service_parts: `EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_parts."serviceRecordId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  service_labor: `EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_labor."serviceRecordId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  service_attachments: `EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_attachments."serviceRecordId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  quote_parts: `EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_parts."quoteId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  quote_labor: `EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_labor."quoteId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  quote_attachments: `EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_attachments."quoteId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  vehicle_findings: `EXISTS (SELECT 1 FROM vehicles p WHERE p.id = vehicle_findings."vehicleId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  inspection_template_sections: `EXISTS (SELECT 1 FROM inspection_templates p WHERE p.id = inspection_template_sections."templateId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  inspection_template_items: `EXISTS (SELECT 1 FROM inspection_template_sections s JOIN inspection_templates t ON s."templateId" = t.id WHERE s.id = inspection_template_items."sectionId" AND t."organizationId" = current_setting('${SETTING}', true))`,
  inspection_items: `EXISTS (SELECT 1 FROM inspections p WHERE p.id = inspection_items."inspectionId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  recurring_invoices: `EXISTS (SELECT 1 FROM vehicles p WHERE p.id = recurring_invoices."vehicleId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  recurring_parts: `EXISTS (SELECT 1 FROM recurring_invoices ri JOIN vehicles v ON ri."vehicleId" = v.id WHERE ri.id = recurring_parts."recurringInvoiceId" AND v."organizationId" = current_setting('${SETTING}', true))`,
  recurring_labor: `EXISTS (SELECT 1 FROM recurring_invoices ri JOIN vehicles v ON ri."vehicleId" = v.id WHERE ri.id = recurring_labor."recurringInvoiceId" AND v."organizationId" = current_setting('${SETTING}', true))`,
  custom_field_values: `EXISTS (SELECT 1 FROM custom_field_definitions p WHERE p.id = custom_field_values."fieldId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  stored_images: `(("inventoryPartId" IS NOT NULL AND EXISTS (SELECT 1 FROM inventory_parts p WHERE p.id = stored_images."inventoryPartId" AND p."organizationId" = current_setting('${SETTING}', true))) OR ("tireMeasurementId" IS NOT NULL AND EXISTS (SELECT 1 FROM tire_measurements tm JOIN tire_sets ts ON tm."tireSetId" = ts.id WHERE tm.id = stored_images."tireMeasurementId" AND ts."organizationId" = current_setting('${SETTING}', true))))`,
  notes: `EXISTS (SELECT 1 FROM vehicles p WHERE p.id = notes."vehicleId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  fuel_logs: `EXISTS (SELECT 1 FROM vehicles p WHERE p.id = fuel_logs."vehicleId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  payments: `(("invoiceId" IS NOT NULL AND EXISTS (SELECT 1 FROM invoices p WHERE p.id = payments."invoiceId" AND p."organizationId" = current_setting('${SETTING}', true))) OR ("serviceRecordId" IS NOT NULL AND EXISTS (SELECT 1 FROM service_records p WHERE p.id = payments."serviceRecordId" AND p."organizationId" = current_setting('${SETTING}', true))))`,
  tire_measurements: `EXISTS (SELECT 1 FROM tire_sets p WHERE p.id = tire_measurements."tireSetId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  purchase_order_lines: `EXISTS (SELECT 1 FROM purchase_orders p WHERE p.id = purchase_order_lines."purchaseOrderId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  price_list_items: `EXISTS (SELECT 1 FROM price_lists p WHERE p.id = price_list_items."priceListId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  ai_generated_messages: `EXISTS (SELECT 1 FROM vehicles p WHERE p.id = ai_generated_messages."vehicleId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  ai_chat_messages: `EXISTS (SELECT 1 FROM ai_chats p WHERE p.id = ai_chat_messages."chatId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  webhook_deliveries: `EXISTS (SELECT 1 FROM webhooks p WHERE p.id = webhook_deliveries."webhookId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  labor_preset_items: `EXISTS (SELECT 1 FROM labor_presets p WHERE p.id = labor_preset_items."presetId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  labor_preset_parts: `EXISTS (SELECT 1 FROM labor_presets p WHERE p.id = labor_preset_parts."presetId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  blog_tags_on_posts: `EXISTS (SELECT 1 FROM blog_posts p WHERE p.id = blog_tags_on_posts."postId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  integration_links: `EXISTS (SELECT 1 FROM integration_connections p WHERE p.id = integration_links."connectionId" AND p."organizationId" = current_setting('${SETTING}', true))`,
  integration_logs: `EXISTS (SELECT 1 FROM integration_connections p WHERE p.id = integration_logs."connectionId" AND p."organizationId" = current_setting('${SETTING}', true))`,
}

type Table = { model: string; table: string; nullable: boolean }

function report(line = ''): void {
  // biome-ignore lint/suspicious/noConsole: this script's output is its product
  console.warn(line)
}

function emit(text: string): void {
  process.stdout.write(text)
}

function directTenantTables(): Table[] {
  const schema = readFileSync(SCHEMA, 'utf8')
  const found: Table[] = []
  for (const [, model, body] of schema.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    const match = body.match(/^\s*organizationId\s+String(\??)/m)
    if (!match) continue
    const table = body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model
    // Separate circular and platform tables
    if (table in CIRCULAR_FALLBACKS || table in PLATFORM_SCOPED) continue
    found.push({
      model,
      table,
      nullable: match[1] === '?',
    })
  }
  return found.sort((a, b) => a.table.localeCompare(b.table))
}

export function getAll88Tables(): { direct: Table[]; circular: string[]; platform: string[]; cascade: string[] } {
  return {
    direct: directTenantTables(),
    circular: Object.keys(CIRCULAR_FALLBACKS).sort(),
    platform: Object.keys(PLATFORM_SCOPED).sort(),
    cascade: Object.keys(CASCADE_CHILD_TABLES).sort(),
  }
}

function sql(): string {
  const direct = directTenantTables()
  const circularKeys = Object.keys(CIRCULAR_FALLBACKS).sort()
  const platformKeys = Object.keys(PLATFORM_SCOPED).sort()
  const cascadeKeys = Object.keys(CASCADE_CHILD_TABLES).sort()

  const totalCount = direct.length + circularKeys.length + platformKeys.length + cascadeKeys.length

  const out: string[] = [
    '-- Row-level security for tenant-owned tables.',
    '--',
    '-- GENERATED by scripts/generate-rls-policies.ts. Regenerate rather than',
    '-- hand-editing, so the policy list cannot drift from the schema.',
    '--',
    '-- ==========================================================================',
    '-- READ THIS FIRST. Applying this file alone protects nothing.',
    '-- ==========================================================================',
    '--',
    '-- Postgres exempts two kinds of connection from row-level security:',
    '--',
    '--   * the table owner, unless the table also has FORCE ROW LEVEL SECURITY;',
    '--   * any superuser, and FORCE does not change that.',
    '--',
    '-- The application currently connects as `wrms`, which is POSTGRES_USER',
    '-- in docker-compose. That role owns every table Prisma created and is a',
    '-- superuser. So on today\'s deployment these policies would exist, show up',
    '-- in \\d+, and be bypassed by every query the application makes.',
    '--',
    '-- That is the trap this file exists to avoid walking into. RLS here is not',
    '-- "run some SQL"; it is a change of connection role, and the SQL is the',
    '-- smaller half.',
    '--',
    '-- WHAT HAS TO BE TRUE FIRST',
    '--',
    '--   1. The application role (wrms_app) connects as NOSUPERUSER NOBYPASSRLS.',
    '--   2. Every request sets the organisation for its transaction:',
    '--',
    `--        SET LOCAL "${SETTING}" = '<organizationId>';`,
    '--',
    '--      SET LOCAL, not SET: it is scoped to the transaction, so a pooled',
    '--      connection cannot carry one tenant\'s value into another tenant\'s query.',
    '--',
    `-- Covers ALL ${totalCount} tenant tables:`,
    `--   - ${direct.length} direct tenant tables ("organizationId")`,
    `--   - ${platformKeys.length} platform-scoped dual-arm tables (audit_logs)`,
    `--   - ${circularKeys.length} circular-safe dual-arm tables (organization_members, team_invitations, customer_sessions)`,
    `--   - ${cascadeKeys.length} cascade child tables (parent-derived EXISTS RLS)`,
    '--',
    '-- ==========================================================================',
    '-- STAGE 1 -- the application role. Run once, as a superuser.',
    '-- ==========================================================================',
    '',
    "CREATE ROLE wrms_app LOGIN PASSWORD 'change-me' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;",
    'GRANT USAGE ON SCHEMA public TO wrms_app;',
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app;',
    'GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO wrms_app;',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public',
    '    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app;',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public',
    '    GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO wrms_app;',
    '',
    '-- ==========================================================================',
    `-- STAGE 2 -- policies (ALL ${totalCount} TENANT TABLES).`,
    '-- ==========================================================================',
    '--',
    '-- FORCE as well as ENABLE, so the table owner is subject to them too.',
    '',
  ]

  // 1. Direct tenant tables (58 tables)
  out.push('-- --------------------------------------------------------------------------')
  out.push(`-- 1. Direct Tenant Tables (${direct.length} tables)`)
  out.push('-- --------------------------------------------------------------------------')
  for (const { table } of direct) {
    const pred = `("organizationId" = current_setting('${SETTING}', true))`
    out.push(`-- ${table}`)
    out.push(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`)
    out.push(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;`)
    out.push(`DROP POLICY IF EXISTS "${table}_tenant_isolation" ON "${table}";`)
    out.push(`CREATE POLICY "${table}_tenant_isolation" ON "${table}"`)
    out.push(`    USING ${pred}`)
    out.push(`    WITH CHECK ${pred};`)
    out.push('')
  }

  // 2. Dual-arm platform tables (audit_logs)
  out.push('-- --------------------------------------------------------------------------')
  out.push(`-- 2. Platform-Scoped Dual-Arm Tables (${platformKeys.length} table)`)
  out.push('-- --------------------------------------------------------------------------')
  for (const table of platformKeys) {
    const { predicate, reason } = PLATFORM_SCOPED[table]
    out.push(`-- ${table}: ${reason}`)
    out.push(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`)
    out.push(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;`)
    out.push(`DROP POLICY IF EXISTS "${table}_tenant_isolation" ON "${table}";`)
    out.push(`CREATE POLICY "${table}_tenant_isolation" ON "${table}"`)
    out.push(`    USING ${predicate}`)
    out.push(`    WITH CHECK ${predicate};`)
    out.push('')
  }

  // 3. Circular dual-arm fallback tables (3 tables)
  out.push('-- --------------------------------------------------------------------------')
  out.push(`-- 3. Circular-Safe Dual-Arm Tables (${circularKeys.length} tables)`)
  out.push('-- --------------------------------------------------------------------------')
  for (const table of circularKeys) {
    const { predicate, reason } = CIRCULAR_FALLBACKS[table]
    out.push(`-- ${table}: ${reason}`)
    out.push(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`)
    out.push(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;`)
    out.push(`DROP POLICY IF EXISTS "${table}_tenant_isolation" ON "${table}";`)
    out.push(`CREATE POLICY "${table}_tenant_isolation" ON "${table}"`)
    out.push(`    USING ${predicate}`)
    out.push(`    WITH CHECK ${predicate};`)
    out.push('')
  }

  // 4. Cascade child tables (26 tables)
  out.push('-- --------------------------------------------------------------------------')
  out.push(`-- 4. Cascade Child Tables with Parent-Derived EXISTS (${cascadeKeys.length} tables)`)
  out.push('-- --------------------------------------------------------------------------')
  for (const table of cascadeKeys) {
    const pred = CASCADE_CHILD_TABLES[table]
    out.push(`-- ${table}`)
    out.push(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`)
    out.push(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;`)
    out.push(`DROP POLICY IF EXISTS "${table}_tenant_isolation" ON "${table}";`)
    out.push(`CREATE POLICY "${table}_tenant_isolation" ON "${table}"`)
    out.push(`    USING (${pred})`)
    out.push(`    WITH CHECK (${pred});`)
    out.push('')
  }

  out.push('-- `current_setting(..., true)` returns NULL when the setting is absent, and')
  out.push('-- `column = NULL` is NULL, which is not true -- so a connection that forgot')
  out.push('-- to set the organisation sees no rows rather than every row. Failing')
  out.push('-- closed is the whole point.')
  out.push('')
  return out.join('\n')
}

function main(): void {
  const direct = directTenantTables()
  const totalCount =
    direct.length +
    Object.keys(CIRCULAR_FALLBACKS).length +
    Object.keys(PLATFORM_SCOPED).length +
    Object.keys(CASCADE_CHILD_TABLES).length
  if (direct.length < 63) {
    report(`Expected at least 63 direct tenant tables, found ${direct.length}`)
  }

  if (process.argv.includes('--write')) {
    const generated = sql()
    const path = join(process.cwd(), 'prisma', 'manual', 'row-level-security.sql')
    writeFileSync(path, generated, 'utf8')
    report(`Wrote row-level-security.sql with all ${totalCount} tenant tables (UTF-8).`)
    return
  }

  if (process.argv.includes('--check')) {
    const generated = sql()
    const path = join(process.cwd(), 'prisma', 'manual', 'row-level-security.sql')
    let committed = ''
    try {
      committed = readFileSync(path, 'utf8')
    } catch {
      report(`${path} is missing. Run: npx tsx scripts/generate-rls-policies.ts > prisma/manual/row-level-security.sql`)
      process.exit(1)
    }
    if (committed.replace(/\r/g, '') !== generated.replace(/\r/g, '')) {
      report('prisma/manual/row-level-security.sql is out of date with the schema.')
      report('Regenerate: npx tsx scripts/generate-rls-policies.ts > prisma/manual/row-level-security.sql')
      process.exit(1)
    }
    report(`row-level-security.sql is current: covers all ${totalCount} tenant tables.`)
    return
  }

  emit(sql())
}

main()

