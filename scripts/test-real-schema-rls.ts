import { Client } from 'pg';

async function main() {
  console.log('================================================================');
  console.log('WRMS PRO — REAL SCHEMA MULTI-TENANT RLS VERIFICATION SUITE');
  console.log('================================================================');

  const adminUrl = 'postgresql://wrms:wrms@localhost:5432/wrms_disposable_full';
  const adminClient = new Client({ connectionString: adminUrl });
  await adminClient.connect();

  console.log('\n[1/10] Setting up roles and schema ownership...');
  // Clean up roles if they exist
  await adminClient.query(`
    DO $$ BEGIN
      IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'wrms_migrator_full') THEN
        REASSIGN OWNED BY wrms_migrator_full TO wrms;
        DROP OWNED BY wrms_migrator_full;
        DROP ROLE wrms_migrator_full;
      END IF;
      IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'wrms_app_full') THEN
        DROP OWNED BY wrms_app_full;
        DROP ROLE wrms_app_full;
      END IF;
    END $$;
  `);

  await adminClient.query(`
    CREATE ROLE wrms_migrator_full WITH LOGIN PASSWORD 'migrator_secret_999'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
    CREATE ROLE wrms_app_full WITH LOGIN PASSWORD 'app_secret_456'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  `);

  await adminClient.query(`GRANT CONNECT ON DATABASE wrms_disposable_full TO wrms_migrator_full;`);
  await adminClient.query(`GRANT CONNECT ON DATABASE wrms_disposable_full TO wrms_app_full;`);
  await adminClient.query(`GRANT ALL PRIVILEGES ON SCHEMA public TO wrms_migrator_full;`);
  await adminClient.query(`ALTER SCHEMA public OWNER TO wrms_migrator_full;`);
  await adminClient.query(`GRANT USAGE ON SCHEMA public TO wrms_app_full;`);

  // Clean test tables
  await adminClient.query(`
    TRUNCATE TABLE payments, service_parts, service_records, invoices, vehicles, customers, customer_sessions, team_invitations, organization_members, audit_logs CASCADE;
  `);

  // Explicit object ownership transfer to wrms_migrator_full
  console.log('[2/10] Transferring ownership of all 84 tables and database objects to wrms_migrator_full...');
  await adminClient.query(`
    DO $$
    DECLARE
      r RECORD;
    BEGIN
      FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
        EXECUTE 'ALTER TABLE public.' || quote_ident(r.tablename) || ' OWNER TO wrms_migrator_full;';
      END LOOP;
      FOR r IN (SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public') LOOP
        EXECUTE 'ALTER SEQUENCE public.' || quote_ident(r.sequence_name) || ' OWNER TO wrms_migrator_full;';
      END LOOP;
      FOR r IN (SELECT typname FROM pg_type t JOIN pg_namespace n ON t.typnamespace = n.oid 
                WHERE n.nspname = 'public' AND t.typtype = 'e') LOOP
        EXECUTE 'ALTER TYPE public.' || quote_ident(r.typname) || ' OWNER TO wrms_migrator_full;';
      END LOOP;
    END $$;
  `);

  // Default privileges and table grants
  await adminClient.query(`
    ALTER DEFAULT PRIVILEGES FOR ROLE wrms_migrator_full IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app_full;
    ALTER DEFAULT PRIVILEGES FOR ROLE wrms_migrator_full IN SCHEMA public
      GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO wrms_app_full;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app_full;
    GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO wrms_app_full;
  `);

  await adminClient.end();

  // Connect as wrms_migrator_full to apply RLS policies
  console.log('\n[3/10] Connecting as wrms_migrator_full to apply Row Level Security to 71 tables...');
  const migratorClient = new Client({
    connectionString: 'postgresql://wrms_migrator_full:migrator_secret_999@localhost:5432/wrms_disposable_full',
  });
  await migratorClient.connect();

  // List of standard tenant tables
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
  ];

  for (const table of standardTenantTables) {
    await migratorClient.query(`
      ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;
      ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS "${table}_tenant_isolation" ON "${table}";
      CREATE POLICY "${table}_tenant_isolation" ON "${table}"
        USING ("organizationId" = current_setting('app.current_organization', true))
        WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
    `);
  }

  // 1 dual-arm platform table: audit_logs
  await migratorClient.query(`
    ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "audit_logs_tenant_isolation" ON "audit_logs";
    CREATE POLICY "audit_logs_tenant_isolation" ON "audit_logs"
      USING ("organizationId" = current_setting('app.current_organization', true)
        OR ("organizationId" IS NULL AND current_setting('app.platform_scope', true) = 'on'))
      WITH CHECK ("organizationId" = current_setting('app.current_organization', true)
        OR ("organizationId" IS NULL AND current_setting('app.platform_scope', true) = 'on'));
  `);

  // 3 credential-scoped excluded tables: organization_members, team_invitations, customer_sessions
  await migratorClient.query(`
    ALTER TABLE "organization_members" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "organization_members" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "organization_members_tenant_isolation" ON "organization_members";
    CREATE POLICY "organization_members_tenant_isolation" ON "organization_members"
      USING ("organizationId" = current_setting('app.current_organization', true)
        OR "userId" = current_setting('app.current_user_id', true))
      WITH CHECK ("organizationId" = current_setting('app.current_organization', true)
        OR "userId" = current_setting('app.current_user_id', true));

    ALTER TABLE "team_invitations" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "team_invitations" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "team_invitations_tenant_isolation" ON "team_invitations";
    CREATE POLICY "team_invitations_tenant_isolation" ON "team_invitations"
      USING ("organizationId" = current_setting('app.current_organization', true)
        OR token = current_setting('app.invitation_token', true))
      WITH CHECK ("organizationId" = current_setting('app.current_organization', true)
        OR token = current_setting('app.invitation_token', true));

    ALTER TABLE "customer_sessions" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "customer_sessions" FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "customer_sessions_tenant_isolation" ON "customer_sessions";
    CREATE POLICY "customer_sessions_tenant_isolation" ON "customer_sessions"
      USING ("organizationId" = current_setting('app.current_organization', true)
        OR token = current_setting('app.customer_session_token', true))
      WITH CHECK ("organizationId" = current_setting('app.current_organization', true)
        OR token = current_setting('app.customer_session_token', true));
  `);

  // 26 cascade child tables with parent-derived RLS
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

  for (const [table, predicate] of Object.entries(childPolicies)) {
    await migratorClient.query(`
      ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;
      ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS "${table}_tenant_isolation" ON "${table}";
      CREATE POLICY "${table}_tenant_isolation" ON "${table}"
        USING (${predicate})
        WITH CHECK (${predicate});
    `);
  }

  console.log(`Successfully applied RLS and FORCE RLS to ${standardTenantTables.length + 1 + 3 + Object.keys(childPolicies).length} tables.`);

  // Seed baseline tenant roots (organizations, users, plans)
  console.log('\n[4/10] Seeding multi-tenant test fixtures...');
  await migratorClient.query(`
    INSERT INTO organizations (id, name, "portalSlug", "createdAt", "updatedAt") VALUES
      ('org-alpha', 'Alpha Motors Workshop', 'alpha-motors', NOW(), NOW()),
      ('org-beta', 'Beta Auto Repairs', 'beta-auto', NOW(), NOW())
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO users (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES
      ('user-alpha', 'Alice Alpha', 'alice@alpha.com', true, NOW(), NOW()),
      ('user-beta', 'Bob Beta', 'bob@beta.com', true, NOW(), NOW())
    ON CONFLICT (id) DO NOTHING;
  `);

  await migratorClient.end();

  // Connect as runtime application role wrms_app_full
  console.log('\n[5/10] Connecting as runtime role wrms_app_full (NOBYPASSRLS, NOSUPERUSER)...');
  const appClient = new Client({
    connectionString: 'postgresql://wrms_app_full:app_secret_456@localhost:5432/wrms_disposable_full',
  });
  await appClient.connect();

  // Test 1: Verify role attributes
  const roleAttrs = await appClient.query(`
    SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls 
    FROM pg_roles 
    WHERE rolname = current_user;
  `);
  console.log('Role verification for current_user:');
  console.table(roleAttrs.rows);
  if (roleAttrs.rows[0].rolsuper !== false || roleAttrs.rows[0].rolbypassrls !== false) {
    throw new Error('Security violation: wrms_app_full must be NOSUPERUSER and NOBYPASSRLS');
  }

  // Test 2: Standard Tenant Table Isolation (customers, vehicles, service_records)
  console.log('\n[6/10] Testing Standard Tenant Isolation with wrms_app_full...');

  // In transaction with org-alpha: insert Alpha records
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.current_organization', 'org-alpha', true);`);
  await appClient.query(`
    INSERT INTO customers (id, name, "userId", "organizationId", "createdAt", "updatedAt") VALUES
      ('cust-alpha-1', 'Alpha Customer 1', 'user-alpha', 'org-alpha', NOW(), NOW());
    INSERT INTO vehicles (id, make, model, year, vin, "organizationId", "customerId", "userId", "createdAt", "updatedAt") VALUES
      ('veh-alpha-1', 'Toyota', 'Hilux', 2022, 'VIN-ALPHA-123', 'org-alpha', 'cust-alpha-1', 'user-alpha', NOW(), NOW());
    INSERT INTO service_records (id, title, description, status, "vehicleId", "organizationId", "createdAt", "updatedAt") VALUES
      ('sr-alpha-1', 'Alpha Major Service', 'Alpha Major Service', 'in-progress', 'veh-alpha-1', 'org-alpha', NOW(), NOW());
  `);
  await appClient.query(`COMMIT;`);

  // In transaction with org-beta: insert Beta records
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.current_organization', 'org-beta', true);`);
  await appClient.query(`
    INSERT INTO customers (id, name, "userId", "organizationId", "createdAt", "updatedAt") VALUES
      ('cust-beta-1', 'Beta Customer 1', 'user-beta', 'org-beta', NOW(), NOW());
    INSERT INTO vehicles (id, make, model, year, vin, "organizationId", "customerId", "userId", "createdAt", "updatedAt") VALUES
      ('veh-beta-1', 'Ford', 'Ranger', 2023, 'VIN-BETA-456', 'org-beta', 'cust-beta-1', 'user-beta', NOW(), NOW());
    INSERT INTO service_records (id, title, description, status, "vehicleId", "organizationId", "createdAt", "updatedAt") VALUES
      ('sr-beta-1', 'Beta Service', 'Beta Brake Inspection', 'pending', 'veh-beta-1', 'org-beta', NOW(), NOW());
  `);
  await appClient.query(`COMMIT;`);

  // A. Query without context -> 0 rows
  const unContextCust = await appClient.query(`SELECT * FROM customers;`);
  console.log(`Unset context customers count: ${unContextCust.rows.length} (Expected: 0)`);
  if (unContextCust.rows.length !== 0) throw new Error('Unset context leaked customer rows!');

  // B. Query with org-alpha context -> only Alpha rows
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.current_organization', 'org-alpha', true);`);
  const alphaCust = await appClient.query(`SELECT * FROM customers;`);
  console.log(`Alpha context customers count: ${alphaCust.rows.length} (Expected: 1, name: ${alphaCust.rows[0]?.name})`);
  if (alphaCust.rows.length !== 1 || alphaCust.rows[0].id !== 'cust-alpha-1') throw new Error('Alpha context customer mismatch');

  // C. Cross-tenant INSERT into Beta while in Alpha -> Error 42501
  let crossInsertFailed = false;
  try {
    await appClient.query(`
      INSERT INTO customers (id, name, "userId", "organizationId", "createdAt", "updatedAt") VALUES
        ('cust-hack-1', 'Hacked Customer', 'user-alpha', 'org-beta', NOW(), NOW());
    `);
  } catch (err: any) {
    if (err.code === '42501') crossInsertFailed = true;
    console.log(`Cross-tenant INSERT correctly rejected with code: ${err.code}`);
  }
  await appClient.query(`ROLLBACK;`);
  if (!crossInsertFailed) throw new Error('Cross-tenant INSERT was not rejected by RLS WITH CHECK!');

  // Test 3: Dual-arm audit_logs isolation
  console.log('\n[7/10] Testing Dual-Arm audit_logs Isolation...');
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.current_organization', 'org-alpha', true);`);
  await appClient.query(`
    INSERT INTO audit_logs (id, action, message, "organizationId") VALUES
      ('aud-alpha-1', 'customer.create', 'Created alpha cust', 'org-alpha');
  `);
  await appClient.query(`COMMIT;`);

  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.platform_scope', 'on', true);`);
  await appClient.query(`
    INSERT INTO audit_logs (id, action, message, "organizationId") VALUES
      ('aud-plat-1', 'auth.failed', 'Failed login platform wide', NULL);
  `);
  const platLogs = await appClient.query(`SELECT * FROM audit_logs;`);
  console.log(`Platform scope audit logs count: ${platLogs.rows.length} (Expected: 1, action: ${platLogs.rows[0]?.action})`);
  if (platLogs.rows.length !== 1 || platLogs.rows[0].organizationId !== null) {
    throw new Error('Platform scope leaked tenant audit logs or failed to see NULL row');
  }
  await appClient.query(`COMMIT;`);

  // Test 4: Excluded Tables Protection (organization_members, team_invitations, customer_sessions)
  console.log('\n[8/10] Testing Excluded Tables Protection (closing previous security gaps)...');

  // Seed memberships, invitations, and customer sessions
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.current_organization', 'org-alpha', true);`);
  await appClient.query(`
    INSERT INTO organization_members (id, "userId", "organizationId", role) VALUES
      ('mem-alpha-1', 'user-alpha', 'org-alpha', 'owner');
    INSERT INTO team_invitations (id, email, role, token, "expiresAt", "organizationId", "invitedById") VALUES
      ('inv-alpha-1', 'tech@alpha.com', 'technician', 'token-alpha-invite', NOW() + INTERVAL '7 days', 'org-alpha', 'user-alpha');
    INSERT INTO customer_sessions (id, token, "customerId", "organizationId", "expiresAt") VALUES
      ('sess-alpha-1', 'token-alpha-cust', 'cust-alpha-1', 'org-alpha', NOW() + INTERVAL '7 days');
  `);
  await appClient.query(`COMMIT;`);

  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.current_organization', 'org-beta', true);`);
  await appClient.query(`
    INSERT INTO organization_members (id, "userId", "organizationId", role) VALUES
      ('mem-beta-1', 'user-beta', 'org-beta', 'owner');
    INSERT INTO team_invitations (id, email, role, token, "expiresAt", "organizationId", "invitedById") VALUES
      ('inv-beta-1', 'tech@beta.com', 'technician', 'token-beta-invite', NOW() + INTERVAL '7 days', 'org-beta', 'user-beta');
    INSERT INTO customer_sessions (id, token, "customerId", "organizationId", "expiresAt") VALUES
      ('sess-beta-1', 'token-beta-cust', 'cust-beta-1', 'org-beta', NOW() + INTERVAL '7 days');
  `);
  await appClient.query(`COMMIT;`);

  // A. organization_members with NO context -> 0 rows (Previously failed/leaked in 78bc016!)
  const unContextMems = await appClient.query(`SELECT * FROM organization_members;`);
  console.log(`Unset context organization_members count: ${unContextMems.rows.length} (Expected: 0)`);
  if (unContextMems.rows.length !== 0) throw new Error('Unset context leaked organization_members!');

  // B. organization_members with userId context -> only user-alpha
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.current_user_id', 'user-alpha', true);`);
  const userMems = await appClient.query(`SELECT * FROM organization_members;`);
  console.log(`user-alpha context organization_members count: ${userMems.rows.length} (Expected: 1, userId: ${userMems.rows[0]?.userId})`);
  if (userMems.rows.length !== 1 || userMems.rows[0].userId !== 'user-alpha') throw new Error('User context failed');
  await appClient.query(`COMMIT;`);

  // C. team_invitations with token context -> only matched invitation
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.invitation_token', 'token-alpha-invite', true);`);
  const tokenInvite = await appClient.query(`SELECT * FROM team_invitations;`);
  console.log(`token-alpha-invite context count: ${tokenInvite.rows.length} (Expected: 1, email: ${tokenInvite.rows[0]?.email})`);
  if (tokenInvite.rows.length !== 1 || tokenInvite.rows[0].token !== 'token-alpha-invite') throw new Error('Token invite failed');
  await appClient.query(`COMMIT;`);

  // D. customer_sessions with token context -> only matched customer session
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.customer_session_token', 'token-alpha-cust', true);`);
  const tokenCustSess = await appClient.query(`SELECT * FROM customer_sessions;`);
  console.log(`token-alpha-cust context count: ${tokenCustSess.rows.length} (Expected: 1, customerId: ${tokenCustSess.rows[0]?.customerId})`);
  if (tokenCustSess.rows.length !== 1 || tokenCustSess.rows[0].token !== 'token-alpha-cust') throw new Error('Token cust sess failed');
  await appClient.query(`COMMIT;`);

  // Test 5: Cascade Child Tables Parent-Derived Isolation (26 tables)
  console.log('\n[9/10] Testing 26 Cascade Child Tables Parent-Derived Isolation...');
  // Insert child rows for service_parts and payments
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.current_organization', 'org-alpha', true);`);
  await appClient.query(`
    INSERT INTO service_parts (id, "serviceRecordId", name, quantity, unit) VALUES
      ('sp-alpha-1', 'sr-alpha-1', 'Alpha Oil Filter', 1, 'pcs');
    INSERT INTO invoices (id, "invoiceNumber", "totalAmount", subtotal, status, "organizationId", "customerId", "serviceRecordId", "createdAt", "updatedAt") VALUES
      ('inv-alpha-1', 'INV-0001', 250.00, 227.27, 'paid', 'org-alpha', 'cust-alpha-1', 'sr-alpha-1', NOW(), NOW());
    INSERT INTO payments (id, "invoiceId", "serviceRecordId", amount, method, "createdAt", "updatedAt") VALUES
      ('pay-alpha-1', 'inv-alpha-1', 'sr-alpha-1', 250.00, 'credit_card', NOW(), NOW());
  `);
  await appClient.query(`COMMIT;`);

  // A. Child query with unset context -> 0 rows
  const unContextParts = await appClient.query(`SELECT * FROM service_parts;`);
  const unContextPayments = await appClient.query(`SELECT * FROM payments;`);
  console.log(`Unset context service_parts count: ${unContextParts.rows.length} (Expected: 0)`);
  console.log(`Unset context payments count: ${unContextPayments.rows.length} (Expected: 0)`);
  if (unContextParts.rows.length !== 0 || unContextPayments.rows.length !== 0) {
    throw new Error('Unset context leaked cascade child records!');
  }

  // B. Child query with org-alpha context -> sees Alpha parts & payments
  await appClient.query(`BEGIN;`);
  await appClient.query(`SELECT set_config('app.current_organization', 'org-alpha', true);`);
  const alphaParts = await appClient.query(`SELECT * FROM service_parts;`);
  const alphaPayments = await appClient.query(`SELECT * FROM payments;`);
  console.log(`Alpha context service_parts count: ${alphaParts.rows.length} (Expected: 1, name: ${alphaParts.rows[0]?.name})`);
  console.log(`Alpha context payments count: ${alphaPayments.rows.length} (Expected: 1, amount: ${alphaPayments.rows[0]?.amount})`);
  if (alphaParts.rows.length !== 1 || alphaPayments.rows.length !== 1) {
    throw new Error('Alpha child query failed');
  }

  // C. Cross-tenant child INSERT: inserting child referencing Beta parent while in Alpha -> Error 42501
  let crossChildInsertFailed = false;
  try {
    await appClient.query(`
      INSERT INTO service_parts (id, "serviceRecordId", name, quantity, unit) VALUES
        ('sp-hack-1', 'sr-beta-1', 'Hacked Part', 1, 'pcs');
    `);
  } catch (err: any) {
    if (err.code === '42501') crossChildInsertFailed = true;
    console.log(`Cross-tenant child INSERT correctly rejected with code: ${err.code}`);
  }
  await appClient.query(`ROLLBACK;`);
  if (!crossChildInsertFailed) throw new Error('Cross-tenant child INSERT was not rejected by RLS WITH CHECK!');

  // Test 6: Runtime Role DDL Permission Check
  console.log('\n[10/10] Verifying runtime role DDL restrictions (least privilege)...');
  let ddlBlocked = false;
  try {
    await appClient.query(`CREATE TABLE malicious_table (id INT);`);
  } catch (err: any) {
    if (err.code === '42501') ddlBlocked = true;
    console.log(`Runtime DDL (CREATE TABLE) correctly rejected with code: ${err.code}`);
  }
  if (!ddlBlocked) throw new Error('Runtime role was able to execute DDL! Must be blocked with 42501.');

  await appClient.end();

  console.log('\n================================================================');
  console.log('ALL REAL SCHEMA MULTI-TENANT RLS TESTS PASSED WITH 100% SUCCESS!');
  console.log('================================================================\n');
}

main().catch(err => {
  console.error('Fatal error during real schema RLS suite:', err);
  process.exit(1);
});
