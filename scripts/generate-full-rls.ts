import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

function main() {
  const standardTenantTables = [
    'ai_chats', 'app_settings', 'custom_field_definitions', 'customer_magic_links',
    'customer_sms_codes', 'customers', 'dashboard_widgets', 'inspection_quote_requests',
    'inspection_templates', 'inspections', 'inventory_parts', 'invoices', 'labor_presets',
    'notifications', 'price_lists', 'purchase_orders', 'quotes', 'reminders',
    'report_schedules', 'roles', 'scheduled_messages', 'service_records',
    'service_requests', 'sms_messages', 'status_reports', 'stock_movements',
    'subscriptions', 'suppliers', 'technicians', 'telegram_messages',
    'time_entries', 'tire_locations', 'tire_movements', 'tire_sets',
    'tire_set_attachments', 'tire_treatments', 'tire_warehouses', 'vehicles',
    'webhooks', 'whatsapp_messages', 'work_bays'
  ].sort();

  const childPolicies: Record<string, string> = {
    service_parts: `EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_parts."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    service_labor: `EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_labor."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    service_attachments: `EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_attachments."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    quote_parts: `EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_parts."quoteId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    quote_labor: `EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_labor."quoteId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    quote_attachments: `EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_attachments."quoteId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    vehicle_findings: `EXISTS (SELECT 1 FROM vehicles p WHERE p.id = vehicle_findings."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    inspection_template_sections: `EXISTS (SELECT 1 FROM inspection_templates p WHERE p.id = inspection_template_sections."templateId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    inspection_template_items: `EXISTS (SELECT 1 FROM inspection_template_sections s JOIN inspection_templates t ON s."templateId" = t.id WHERE s.id = inspection_template_items."sectionId" AND t."organizationId" = current_setting('app.current_organization', true))`,
    inspection_items: `EXISTS (SELECT 1 FROM inspections p WHERE p.id = inspection_items."inspectionId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    recurring_invoices: `EXISTS (SELECT 1 FROM vehicles p WHERE p.id = recurring_invoices."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    recurring_parts: `EXISTS (SELECT 1 FROM recurring_invoices ri JOIN vehicles v ON ri."vehicleId" = v.id WHERE ri.id = recurring_parts."recurringInvoiceId" AND v."organizationId" = current_setting('app.current_organization', true))`,
    recurring_labor: `EXISTS (SELECT 1 FROM recurring_invoices ri JOIN vehicles v ON ri."vehicleId" = v.id WHERE ri.id = recurring_labor."recurringInvoiceId" AND v."organizationId" = current_setting('app.current_organization', true))`,
    custom_field_values: `EXISTS (SELECT 1 FROM custom_field_definitions p WHERE p.id = custom_field_values."fieldId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    stored_images: `("inventoryPartId" IS NOT NULL AND EXISTS (SELECT 1 FROM inventory_parts p WHERE p.id = stored_images."inventoryPartId" AND p."organizationId" = current_setting('app.current_organization', true))) OR ("tireMeasurementId" IS NOT NULL AND EXISTS (SELECT 1 FROM tire_measurements tm JOIN tire_sets ts ON tm."tireSetId" = ts.id WHERE tm.id = stored_images."tireMeasurementId" AND ts."organizationId" = current_setting('app.current_organization', true)))`,
    notes: `EXISTS (SELECT 1 FROM vehicles p WHERE p.id = notes."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    fuel_logs: `EXISTS (SELECT 1 FROM vehicles p WHERE p.id = fuel_logs."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    payments: `("invoiceId" IS NOT NULL AND EXISTS (SELECT 1 FROM invoices p WHERE p.id = payments."invoiceId" AND p."organizationId" = current_setting('app.current_organization', true))) OR ("serviceRecordId" IS NOT NULL AND EXISTS (SELECT 1 FROM service_records p WHERE p.id = payments."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true)))`,
    tire_measurements: `EXISTS (SELECT 1 FROM tire_sets p WHERE p.id = tire_measurements."tireSetId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    purchase_order_lines: `EXISTS (SELECT 1 FROM purchase_orders p WHERE p.id = purchase_order_lines."purchaseOrderId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    price_list_items: `EXISTS (SELECT 1 FROM price_lists p WHERE p.id = price_list_items."priceListId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    ai_generated_messages: `EXISTS (SELECT 1 FROM vehicles p WHERE p.id = ai_generated_messages."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    ai_chat_messages: `EXISTS (SELECT 1 FROM ai_chats p WHERE p.id = ai_chat_messages."chatId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    webhook_deliveries: `EXISTS (SELECT 1 FROM webhooks p WHERE p.id = webhook_deliveries."webhookId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    labor_preset_items: `EXISTS (SELECT 1 FROM labor_presets p WHERE p.id = labor_preset_items."presetId" AND p."organizationId" = current_setting('app.current_organization', true))`,
    labor_preset_parts: `EXISTS (SELECT 1 FROM labor_presets p WHERE p.id = labor_preset_parts."presetId" AND p."organizationId" = current_setting('app.current_organization', true))`,
  };

  const sql: string[] = [
    '-- ==========================================================================',
    '-- WRMS PRO — FULL-SCHEMA ROW-LEVEL SECURITY & LEAST-PRIVILEGE ARCHITECTURE',
    '-- ==========================================================================',
    '--',
    '-- Covers all 71 multi-tenant tables:',
    '--   - 41 Standard Root Tenant Tables ("organizationId" = app.current_organization)',
    '--   - 1 Dual-Arm Platform / Tenant Audit Table (audit_logs)',
    '--   - 3 Credential-Scoped Excluded Tables (organization_members, team_invitations, customer_sessions)',
    '--   - 26 Cascade Child Tables (parent-derived EXISTS RLS policies)',
    '--',
    '-- Non-Tenant & Platform Tables Exempt from RLS (13 tables):',
    '--   - Better Auth Roots (6): users, sessions, accounts, verifications, two_factor, passkeys',
    '--   - Platform Tables (6): organizations, permissions, system_settings, subscription_plans, job_leases, rate_limit_counters',
    '--   - Migration Tracking (1): _prisma_migrations',
    '-- Total Database Schema Tables: 71 + 13 = 84 tables',
    '--',
    '-- ==========================================================================',
    '-- STAGE 1: ROLE CREATION & OBJECT OWNERSHIP TRANSFER',
    '-- (Execute once as rds_superuser / postgres)',
    '-- ==========================================================================',
    '',
    '-- 1. Create dedicated migration runner (DDL owner)',
    'CREATE ROLE wrms_migrator WITH LOGIN PASSWORD \'PLACEHOLDER_MIGRATOR_SECRET\'',
    '  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;',
    '',
    '-- 2. Create dedicated runtime application role (DML only, strictly NOBYPASSRLS)',
    'CREATE ROLE wrms_app WITH LOGIN PASSWORD \'PLACEHOLDER_APP_SECRET\'',
    '  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;',
    '',
    'GRANT CONNECT ON DATABASE wrms TO wrms_migrator;',
    'GRANT CONNECT ON DATABASE wrms TO wrms_app;',
    'GRANT ALL PRIVILEGES ON SCHEMA public TO wrms_migrator;',
    'ALTER SCHEMA public OWNER TO wrms_migrator;',
    'GRANT USAGE ON SCHEMA public TO wrms_app;',
    '',
    '-- 3. Explicit object ownership transfer to wrms_migrator',
    '-- (ALTER SCHEMA OWNER does not transfer existing objects)',
    'DO $$',
    'DECLARE',
    '  r RECORD;',
    'BEGIN',
    '  FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = \'public\') LOOP',
    '    EXECUTE \'ALTER TABLE public.\' || quote_ident(r.tablename) || \' OWNER TO wrms_migrator;\';',
    '  END LOOP;',
    '  FOR r IN (SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = \'public\') LOOP',
    '    EXECUTE \'ALTER SEQUENCE public.\' || quote_ident(r.sequence_name) || \' OWNER TO wrms_migrator;\';',
    '  END LOOP;',
    '  FOR r IN (SELECT table_name FROM information_schema.views WHERE table_schema = \'public\') LOOP',
    '    EXECUTE \'ALTER VIEW public.\' || quote_ident(r.table_name) || \' OWNER TO wrms_migrator;\';',
    '  END LOOP;',
    '  FOR r IN (SELECT typname FROM pg_type t JOIN pg_namespace n ON t.typnamespace = n.oid ',
    '            WHERE n.nspname = \'public\' AND t.typtype = \'e\') LOOP',
    '    EXECUTE \'ALTER TYPE public.\' || quote_ident(r.typname) || \' OWNER TO wrms_migrator;\';',
    '  END LOOP;',
    'END $$;',
    '',
    '-- 4. Default privileges for future migrations',
    'ALTER DEFAULT PRIVILEGES FOR ROLE wrms_migrator IN SCHEMA public',
    '  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app;',
    'ALTER DEFAULT PRIVILEGES FOR ROLE wrms_migrator IN SCHEMA public',
    '  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO wrms_app;',
    '',
    '-- 5. Existing object grants to wrms_app',
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app;',
    'GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO wrms_app;',
    '',
    '-- ==========================================================================',
    '-- STAGE 2: ROW LEVEL SECURITY POLICIES (71 TABLES)',
    '-- ==========================================================================',
    '',
  ];

  // 1. Standard tables
  sql.push('-- ── A. Standard Root Tenant Tables (41 Tables) ──────────────────────');
  for (const table of standardTenantTables) {
    sql.push(`-- Table: ${table}`);
    sql.push(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`);
    sql.push(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;`);
    sql.push(`DROP POLICY IF EXISTS "${table}_tenant_isolation" ON "${table}";`);
    sql.push(`CREATE POLICY "${table}_tenant_isolation" ON "${table}"`);
    sql.push(`  USING ("organizationId" = current_setting('app.current_organization', true))`);
    sql.push(`  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));`);
    sql.push('');
  }

  // 2. Dual-arm audit_logs
  sql.push('-- ── B. Dual-Arm Platform / Tenant Table (1 Table: audit_logs) ────────');
  sql.push('ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;');
  sql.push('ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;');
  sql.push('DROP POLICY IF EXISTS "audit_logs_tenant_isolation" ON "audit_logs";');
  sql.push('CREATE POLICY "audit_logs_tenant_isolation" ON "audit_logs"');
  sql.push('  USING ("organizationId" = current_setting(\'app.current_organization\', true)');
  sql.push('    OR ("organizationId" IS NULL AND current_setting(\'app.platform_scope\', true) = \'on\'))');
  sql.push('  WITH CHECK ("organizationId" = current_setting(\'app.current_organization\', true)');
  sql.push('    OR ("organizationId" IS NULL AND current_setting(\'app.platform_scope\', true) = \'on\'));');
  sql.push('');

  // 3. Credential-scoped tables
  sql.push('-- ── C. Credential-Scoped Excluded Tables (3 Tables) ──────────────────');
  sql.push('-- 1. organization_members');
  sql.push('ALTER TABLE "organization_members" ENABLE ROW LEVEL SECURITY;');
  sql.push('ALTER TABLE "organization_members" FORCE ROW LEVEL SECURITY;');
  sql.push('DROP POLICY IF EXISTS "organization_members_tenant_isolation" ON "organization_members";');
  sql.push('CREATE POLICY "organization_members_tenant_isolation" ON "organization_members"');
  sql.push('  USING ("organizationId" = current_setting(\'app.current_organization\', true)');
  sql.push('    OR "userId" = current_setting(\'app.current_user_id\', true))');
  sql.push('  WITH CHECK ("organizationId" = current_setting(\'app.current_organization\', true)');
  sql.push('    OR "userId" = current_setting(\'app.current_user_id\', true));');
  sql.push('');

  sql.push('-- 2. team_invitations');
  sql.push('ALTER TABLE "team_invitations" ENABLE ROW LEVEL SECURITY;');
  sql.push('ALTER TABLE "team_invitations" FORCE ROW LEVEL SECURITY;');
  sql.push('DROP POLICY IF EXISTS "team_invitations_tenant_isolation" ON "team_invitations";');
  sql.push('CREATE POLICY "team_invitations_tenant_isolation" ON "team_invitations"');
  sql.push('  USING ("organizationId" = current_setting(\'app.current_organization\', true)');
  sql.push('    OR token = current_setting(\'app.invitation_token\', true))');
  sql.push('  WITH CHECK ("organizationId" = current_setting(\'app.current_organization\', true)');
  sql.push('    OR token = current_setting(\'app.invitation_token\', true));');
  sql.push('');

  sql.push('-- 3. customer_sessions');
  sql.push('ALTER TABLE "customer_sessions" ENABLE ROW LEVEL SECURITY;');
  sql.push('ALTER TABLE "customer_sessions" FORCE ROW LEVEL SECURITY;');
  sql.push('DROP POLICY IF EXISTS "customer_sessions_tenant_isolation" ON "customer_sessions";');
  sql.push('CREATE POLICY "customer_sessions_tenant_isolation" ON "customer_sessions"');
  sql.push('  USING ("organizationId" = current_setting(\'app.current_organization\', true)');
  sql.push('    OR token = current_setting(\'app.customer_session_token\', true))');
  sql.push('  WITH CHECK ("organizationId" = current_setting(\'app.current_organization\', true)');
  sql.push('    OR token = current_setting(\'app.customer_session_token\', true));');
  sql.push('');

  // 4. Cascade child tables
  sql.push('-- ── D. Cascade Child Tables Parent-Derived RLS (26 Tables) ───────────');
  for (const [table, predicate] of Object.entries(childPolicies)) {
    sql.push(`-- Child Table: ${table}`);
    sql.push(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`);
    sql.push(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;`);
    sql.push(`DROP POLICY IF EXISTS "${table}_tenant_isolation" ON "${table}";`);
    sql.push(`CREATE POLICY "${table}_tenant_isolation" ON "${table}"`);
    sql.push(`  USING (${predicate})`);
    sql.push(`  WITH CHECK (${predicate});`);
    sql.push('');
  }

  writeFileSync(join(process.cwd(), 'prisma', 'manual', 'full-schema-row-level-security.sql'), sql.join('\n'), 'utf8');
  console.log('Successfully generated prisma/manual/full-schema-row-level-security.sql (71 tables covered).');
}

main();
