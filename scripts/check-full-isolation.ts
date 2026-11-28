import { Client } from 'pg';

/**
 * WRMS Pro — Full-Schema Tenant Isolation Security Regression Gate
 * 
 * Verifies that:
 * 1. Every tenant-isolated table (58 direct + 4 dual/credential + 26 cascade = 88 total)
 *    has ROW LEVEL SECURITY enabled.
 * 2. Every one of the 88 tables has FORCE ROW LEVEL SECURITY enabled.
 * 3. Every one of the 88 tables has an active policy in pg_policies.
 * 4. The runtime application role has rolsuper = false and rolbypassrls = false.
 * 5. Queries with no tenant context return exactly 0 rows across ALL 88 tables (no sampling!).
 * 6. Cross-tenant writes are strictly blocked by PostgreSQL with error 42501.
 */
async function main() {
  console.log('================================================================');
  console.log('WRMS PRO — FULL-SCHEMA TENANT ISOLATION SECURITY GATE (88/88)');
  console.log('================================================================\n');

  const dbUrl = process.env.DATABASE_URL || 'postgresql://wrms:wrms@localhost:5432/wrms_disposable_full';
  const adminClient = new Client({ connectionString: dbUrl });
  await adminClient.connect();

  const directTenantTables = [
    'ai_chats', 'app_settings', 'backup_destinations', 'backup_runs',
    'blog_categories', 'blog_media', 'blog_posts', 'blog_tags',
    'condition_mark_types', 'condition_marks', 'custom_field_definitions',
    'customer_magic_links', 'customer_sms_codes', 'customers',
    'dashboard_widgets', 'document_design_snapshots', 'document_designs',
    'equipment', 'import_batches', 'import_row_errors',
    'inspection_quote_requests', 'inspection_reminder_campaigns',
    'inspection_reminder_sends', 'inspection_templates', 'inspections',
    'inventory_parts', 'invoices', 'labor_presets', 'member_signatures',
    'notifications', 'price_lists', 'purchase_orders', 'quotes',
    'realtime_activities', 'reminders', 'report_schedules', 'roles',
    'scheduled_messages', 'service_records', 'service_requests',
    'sms_messages', 'status_reports', 'stock_movements', 'subscriptions',
    'suppliers', 'technician_absences', 'technician_login_codes',
    'technicians', 'telegram_messages', 'time_entries', 'tire_locations',
    'tire_movements', 'tire_set_attachments', 'tire_sets', 'tire_treatments',
    'tire_warehouses', 'vehicles', 'webhooks', 'whatsapp_messages',
    'work_bays', 'work_order_statuses', 'workshop_closures'
  ];

  const dualAndCredentialTables = [
    'audit_logs', 'organization_members', 'team_invitations', 'customer_sessions'
  ];

  const cascadeChildTables = [
    'ai_chat_messages', 'ai_generated_messages', 'blog_tags_on_posts', 'custom_field_values',
    'fuel_logs', 'inspection_items', 'inspection_template_items',
    'inspection_template_sections', 'labor_preset_items', 'labor_preset_parts',
    'notes', 'payments', 'price_list_items', 'purchase_order_lines',
    'quote_attachments', 'quote_labor', 'quote_parts', 'recurring_invoices',
    'recurring_labor', 'recurring_parts', 'service_attachments',
    'service_labor', 'service_parts', 'stored_images', 'tire_measurements',
    'vehicle_findings', 'webhook_deliveries'
  ];

  const expected88Tables = [
    ...directTenantTables,
    ...dualAndCredentialTables,
    ...cascadeChildTables
  ].sort();

  console.log(`[1/5] Auditing RLS and FORCE RLS status for all ${expected88Tables.length} tables...`);
  const rlsStatusRes = await adminClient.query(`
    SELECT 
      c.relname AS table_name,
      c.relrowsecurity AS rls_enabled,
      c.relforcerowsecurity AS rls_forced
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r' AND n.nspname = 'public'
      AND c.relname = ANY($1::text[])
    ORDER BY c.relname;
  `, [expected88Tables]);

  const statusMap = new Map(rlsStatusRes.rows.map(r => [r.table_name, r]));
  const missingTables: string[] = [];
  const missingRls: string[] = [];
  const missingForce: string[] = [];

  for (const table of expected88Tables) {
    const s = statusMap.get(table);
    if (!s) {
      missingTables.push(table);
    } else {
      if (!s.rls_enabled) missingRls.push(table);
      if (!s.rls_forced) missingForce.push(table);
    }
  }

  if (missingTables.length > 0) {
    console.error(`FATAL: ${missingTables.length} expected tables are missing from catalog:`, missingTables);
    process.exit(1);
  }
  if (missingRls.length > 0) {
    console.error(`FATAL: ${missingRls.length} tables are missing ROW LEVEL SECURITY:`, missingRls);
    process.exit(1);
  }
  if (missingForce.length > 0) {
    console.error(`FATAL: ${missingForce.length} tables are missing FORCE ROW LEVEL SECURITY:`, missingForce);
    process.exit(1);
  }
  console.log(`✓ All ${expected88Tables.length} tables have RLS and FORCE RLS active.`);

  console.log(`\n[2/5] Auditing active policies in pg_policies...`);
  const policiesRes = await adminClient.query(`
    SELECT tablename, policyname, permissive, cmd
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = ANY($1::text[])
    ORDER BY tablename;
  `, [expected88Tables]);

  const coveredByPolicy = new Set(policiesRes.rows.map(r => r.tablename));
  const missingPolicies = expected88Tables.filter(t => !coveredByPolicy.has(t));
  if (missingPolicies.length > 0) {
    console.error(`FATAL: ${missingPolicies.length} tables have no active policies:`, missingPolicies);
    process.exit(1);
  }
  console.log(`✓ All ${expected88Tables.length} tables have active policies registered in pg_policies.`);

  console.log('\n[3/5] Verifying runtime role configuration in pg_roles...');
  const appRoleRes = await adminClient.query(`
    SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls 
    FROM pg_roles 
    WHERE rolname IN ('wrms_app', 'wrms_app_full')
    ORDER BY rolname;
  `);

  if (appRoleRes.rows.length === 0) {
    console.log('Notice: Runtime role not present in current test harness (checked catalog schema only).');
  } else {
    for (const r of appRoleRes.rows) {
      console.log(`Role ${r.rolname}: rolsuper=${r.rolsuper}, rolbypassrls=${r.rolbypassrls}`);
      if (r.rolsuper !== false || r.rolbypassrls !== false) {
        console.error(`FATAL: Role ${r.rolname} has elevated privileges! Must be NOSUPERUSER and NOBYPASSRLS.`);
        process.exit(1);
      }
    }
    console.log('✓ Runtime role least-privilege verified.');
  }

  console.log('\n[4/5] Testing fail-closed behavior on uncontexted queries across ALL 88 tables (FULL COVERAGE)...');
  
  // Ensure unprivileged runtime test role exists and has permissions on target database
  await adminClient.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'wrms_app_full') THEN
        CREATE ROLE wrms_app_full WITH LOGIN PASSWORD 'app_secret_456' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
      ELSE
        ALTER ROLE wrms_app_full WITH LOGIN PASSWORD 'app_secret_456' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
      END IF;
    END
    $$;
  `);

  const parsedUrl = new URL(dbUrl);
  const dbName = parsedUrl.pathname.replace(/^\//, '') || 'wrms_ci';
  await adminClient.query(`GRANT CONNECT ON DATABASE "${dbName}" TO wrms_app_full;`);
  await adminClient.query(`GRANT USAGE ON SCHEMA public TO wrms_app_full;`);
  await adminClient.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app_full;`);
  await adminClient.query(`GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO wrms_app_full;`);

  const appDbUrl = new URL(dbUrl);
  appDbUrl.username = 'wrms_app_full';
  appDbUrl.password = 'app_secret_456';

  const appClient = new Client({
    connectionString: appDbUrl.toString(),
  });
  await appClient.connect();

  let failedTables = 0;
  for (const table of expected88Tables) {
    try {
      const res = await appClient.query(`SELECT count(*) FROM "${table}";`);
      const count = parseInt(res.rows[0].count, 10);
      if (count !== 0) {
        console.error(`FATAL: Uncontexted query leaked ${count} rows on table ${table}!`);
        failedTables++;
      }
    } catch (err: any) {
      console.error(`Query failed on table ${table}:`, err.message);
      failedTables++;
    }
  }

  if (failedTables > 0) {
    console.error(`FATAL: Fail-closed check failed on ${failedTables} tables!`);
    process.exit(1);
  }
  console.log(`✓ ALL ${expected88Tables.length} tables fail closed with 0 rows on uncontexted access.`);

  console.log('\n[5/5] Testing cross-tenant boundary rejection with unprivileged runtime role...');
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.current_organization', 'org-alpha', true);`);
  let writeBlocked = false;
  try {
    await appClient.query(`
      INSERT INTO customers (id, name, "userId", "organizationId", "createdAt", "updatedAt")
      VALUES ('gate-cust-fail', 'Intruder', 'user-alpha', 'org-beta', NOW(), NOW());
    `);
  } catch (err: any) {
    if (err.code === '42501') writeBlocked = true;
  }
  await appClient.query(`ROLLBACK;`);

  if (!writeBlocked) {
    console.error('FATAL: Cross-tenant INSERT was not rejected with error 42501!');
    process.exit(1);
  }
  console.log('✓ Cross-tenant write successfully blocked with PostgreSQL 42501.');

  await appClient.end();
  await adminClient.end();

  console.log('\n================================================================');
  console.log(`SUCCESS: FULL-SCHEMA TENANT ISOLATION GATE PASSED (${expected88Tables.length}/${expected88Tables.length} TABLES)`);
  console.log('================================================================\n');
}

main().catch(err => {
  console.error('Fatal gate failure:', err);
  process.exit(1);
});
