import { Client } from 'pg';
import { execSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

async function main() {
  console.log('================================================================');
  console.log('WRMS PRO — FULL DISPOSABLE DATABASE BUILD & CATALOG EXPORT');
  console.log('================================================================');

  const adminUrl = 'postgresql://wrms:wrms@localhost:5432/wrms';
  const dbName = 'wrms_disposable_full';
  const targetUrl = `postgresql://wrms:wrms@localhost:5432/${dbName}`;

  const adminClient = new Client({ connectionString: adminUrl });
  await adminClient.connect();

  console.log(`\n[1/5] Dropping and creating fresh database: ${dbName}...`);
  await adminClient.query(`
    SELECT pg_terminate_backend(pid) FROM pg_stat_activity 
    WHERE datname = '${dbName}' AND pid <> pg_backend_pid();
  `);
  await adminClient.query(`DROP DATABASE IF EXISTS ${dbName};`);
  await adminClient.query(`CREATE DATABASE ${dbName};`);
  await adminClient.end();

  console.log('\n[2/5] Running prisma migrate deploy on disposable database...');
  execSync(`npx prisma migrate deploy`, {
    env: {
      ...process.env,
      DATABASE_URL: targetUrl,
    },
    stdio: 'inherit',
  });

  console.log('\n[3/5] Connecting to target database to inspect catalog...');
  const targetClient = new Client({ connectionString: targetUrl });
  await targetClient.connect();

  // 1. Migrations verification
  const migrationsRes = await targetClient.query(`
    SELECT id, migration_name, finished_at, applied_steps_count 
    FROM _prisma_migrations 
    ORDER BY finished_at ASC;
  `);
  console.log(`Applied migrations in _prisma_migrations: ${migrationsRes.rows.length}`);

  // 2. Tables verification
  const tablesRes = await targetClient.query(`
    SELECT 
      c.relname AS table_name,
      pg_catalog.pg_get_userbyid(c.relowner) AS table_owner,
      c.relrowsecurity AS rls_enabled,
      c.relforcerowsecurity AS rls_forced,
      (SELECT count(*) FROM information_schema.columns col WHERE col.table_name = c.relname AND col.table_schema = 'public') AS column_count
    FROM pg_catalog.pg_class c
    LEFT JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r' AND n.nspname = 'public'
    ORDER BY c.relname;
  `);
  console.log(`Total public tables in catalog: ${tablesRes.rows.length}`);

  // 3. Sequences
  const seqRes = await targetClient.query(`
    SELECT sequence_name, data_type, start_value, minimum_value, maximum_value
    FROM information_schema.sequences
    WHERE sequence_schema = 'public'
    ORDER BY sequence_name;
  `);
  console.log(`Total sequences: ${seqRes.rows.length}`);

  // 4. Views / Materialized views
  const viewsRes = await targetClient.query(`
    SELECT table_name, view_definition
    FROM information_schema.views
    WHERE table_schema = 'public'
    ORDER BY table_name;
  `);
  const matViewsRes = await targetClient.query(`
    SELECT matviewname, matviewowner AS owner
    FROM pg_matviews
    WHERE schemaname = 'public'
    ORDER BY matviewname;
  `);
  console.log(`Total views: ${viewsRes.rows.length}, Materialized views: ${matViewsRes.rows.length}`);

  // 5. Functions / Procedures
  const funcsRes = await targetClient.query(`
    SELECT 
      p.proname AS routine_name,
      pg_catalog.pg_get_userbyid(p.proowner) AS owner,
      p.prokind AS kind, -- f=function, p=procedure, a=aggregate, w=window
      pg_catalog.pg_get_function_result(p.oid) AS result_type,
      pg_catalog.pg_get_function_arguments(p.oid) AS argument_types
    FROM pg_catalog.pg_proc p
    LEFT JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
    ORDER BY p.proname;
  `);
  console.log(`Total public routines: ${funcsRes.rows.length}`);

  // 6. Custom Types / Enums
  const typesRes = await targetClient.query(`
    SELECT 
      t.typname AS type_name,
      t.typtype AS type_kind, -- e=enum, c=composite, d=domain
      pg_catalog.pg_get_userbyid(t.typowner) AS owner,
      array_to_string(array_agg(e.enumlabel ORDER BY e.enumsortorder), ', ') AS enum_labels
    FROM pg_catalog.pg_type t
    LEFT JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
    LEFT JOIN pg_catalog.pg_enum e ON t.oid = e.enumtypid
    WHERE n.nspname = 'public' AND t.typtype IN ('e', 'c', 'd')
    GROUP BY t.typname, t.typtype, t.typowner
    ORDER BY t.typname;
  `);
  console.log(`Total user-defined types (enums/composites): ${typesRes.rows.length}`);

  // 7. Extensions
  const extRes = await targetClient.query(`
    SELECT extname, extversion, pg_catalog.pg_get_userbyid(extowner) AS owner
    FROM pg_catalog.pg_extension
    ORDER BY extname;
  `);
  console.log(`Installed extensions: ${extRes.rows.map(r => r.extname).join(', ')}`);

  // 8. Foreign keys with CASCADE DELETE
  const fkeyRes = await targetClient.query(`
    SELECT
      tc.table_name AS child_table,
      kcu.column_name AS child_column,
      ccu.table_name AS parent_table,
      ccu.column_name AS parent_column,
      rc.delete_rule AS on_delete,
      rc.update_rule AS on_update
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
    JOIN information_schema.referential_constraints rc
      ON tc.constraint_name = rc.constraint_name AND tc.table_schema = rc.constraint_schema
    JOIN information_schema.constraint_column_usage ccu
      ON rc.unique_constraint_name = ccu.constraint_name AND rc.constraint_schema = ccu.constraint_schema
    WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
    ORDER BY tc.table_name, kcu.column_name;
  `);
  console.log(`Total foreign key constraints in schema: ${fkeyRes.rows.length}`);

  // 9. Inspect organizationId column presence
  const orgColsRes = await targetClient.query(`
    SELECT table_name, column_name, is_nullable, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'organizationId'
    ORDER BY table_name;
  `);
  console.log(`Tables with organizationId column: ${orgColsRes.rows.length}`);

  await targetClient.end();

  // Export full catalog summary
  const catalogExport = {
    exportDate: new Date().toISOString(),
    databaseName: dbName,
    migrationCount: migrationsRes.rows.length,
    migrations: migrationsRes.rows,
    tableCount: tablesRes.rows.length,
    tables: tablesRes.rows,
    organizationIdTablesCount: orgColsRes.rows.length,
    organizationIdTables: orgColsRes.rows,
    sequencesCount: seqRes.rows.length,
    sequences: seqRes.rows,
    viewsCount: viewsRes.rows.length,
    views: viewsRes.rows,
    materializedViewsCount: matViewsRes.rows.length,
    materializedViews: matViewsRes.rows,
    routinesCount: funcsRes.rows.length,
    routines: funcsRes.rows,
    typesCount: typesRes.rows.length,
    types: typesRes.rows,
    extensions: extRes.rows,
    foreignKeysCount: fkeyRes.rows.length,
    foreignKeys: fkeyRes.rows,
  };

  mkdirSync(join(process.cwd(), 'docs'), { recursive: true });
  writeFileSync(join(process.cwd(), 'docs', 'database-catalog-export.json'), JSON.stringify(catalogExport, null, 2), 'utf8');
  console.log('\n[4/5] Catalog export successfully saved to docs/database-catalog-export.json');

  console.log('\n[5/5] Reconciliation Summary:');
  console.log(`  - Migrations applied: ${migrationsRes.rows.length} (Expected: 61)`);
  console.log(`  - Total tables: ${tablesRes.rows.length} (Expected: 84)`);
  console.log(`  - Tenant-carrying tables: ${orgColsRes.rows.length} (Expected: 45)`);
  console.log(`  - Non-tenant tables: ${tablesRes.rows.length - orgColsRes.rows.length} (Expected: 39: 38 application + 1 _prisma_migrations)`);
}

main().catch(err => {
  console.error('Fatal error during disposable db build:', err);
  process.exit(1);
});
