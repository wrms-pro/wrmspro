// Run with: node scripts/baseline-db.js
const { Client } = require('pg');
const fs = require('fs');

const client = new Client({
  connectionString: 'postgresql://postgres:qkGZJ3eLsHlFuitg@wrms-pro-db.cyvuq28umn4l.us-east-1.rds.amazonaws.com:5432/postgres',
  ssl: { rejectUnauthorized: false },
});

const migrations = [
  '0_init',
  '20260307232727_workorder_duration',
  '20260311184346_audit_log',
  '20260312190308_ai_integration',
  '20260317075019_labor_preset',
  '20260323160120_telegram_messages',
  '20260324171951_barcode',
  '20260324212722_multi_part_images',
  '20260325204612_net_profit',
  '20260326062211_service_unit',
  '20260326082336_technician_assignment',
  '20260327055410_invoice_due_date',
  '20260327083943_customer_status_report',
  '20260329102940_report_scheduler',
  '20260403135129_vehicle_outstanding_items',
  '20260410061236_tax',
  '20260411182756_sms_customer_login',
  '20260412140256_service_package',
  '20260412143333_warranty_tracking',
  '20260501152451_webhooks',
  '20260503000000_vehicle_engine_code',
  '20260525102721_part_markup',
  '20260727200000_inventory_ledger_and_alerts',
  '20260811100000_user_last_seen_version',
  '20260811164154_user_dashboard_layout',
  '20260811170236_dashboard_widgets',
  '20260811180000_customer_number',
  '20260811181500_quote_part_cost',
  '20260811200000_service_record_org_scope',
  '20260812210000_reminder_notifications',
  '20260813160000_reminder_org_scope',
  '20260815120000_inspection_eu_compliance',
  '20260815140000_inspection_defect_suggestions',
  '20260815160000_service_record_inspection_link',
  '20260815180000_inspection_array_nullability',
  '20260815200000_inspection_template_provenance',
  '20260815210000_scheduled_messages',
  '20260816090000_inspection_scale_snapshot',
  '20260820111905_tire_hotel',
  '20260821134531_whatsapp_messages',
  '20260825120000_work_bays',
  '20260826155804_inventory_units_fractional_stock',
  '20260828120000_time_entries',
  '20260829090000_payment_external_id_index',
  '20260829110000_job_leases',
  '20260829120000_rate_limit_counters',
  '20260831010000_money_to_decimal',
  '20260831020000_require_organization_id',
  '20260831164800_backfill_tenant_ids',
  '20260831170200_revert_audit_log_tenant_id',
  '20260831180917_invoice_model',
  '20260903120000_supplier_purchase_orders',
  '20260905120000_invoice_void',
  '20260905140000_price_lists',
  '20260905170000_inventory_adjust_permission',
  '20260906120000_rebrand_package_namespace',
];

async function run() {
  await client.connect();
  console.log('Connected to RDS.');

  // Create migration table if it doesn't exist
  await client.query(`
    DROP TABLE IF EXISTS "_prisma_migrations";
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      id VARCHAR(36) PRIMARY KEY,
      checksum VARCHAR(64) NOT NULL,
      finished_at TIMESTAMPTZ,
      migration_name VARCHAR(255) NOT NULL UNIQUE,
      logs TEXT,
      rolled_back_at TIMESTAMPTZ,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      applied_steps_count INTEGER NOT NULL DEFAULT 0
    )
  `);
  console.log('_prisma_migrations table ready.');

  let inserted = 0;
  let skipped = 0;
  for (const name of migrations) {
    const exists = await client.query(
      `SELECT 1 FROM "_prisma_migrations" WHERE migration_name = $1`, [name]
    );
    if (exists.rows.length > 0) {
      console.log(`  - Skipped (already exists): ${name}`);
      skipped++;
      continue;
    }
    const res = await client.query(
      `INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
       VALUES (gen_random_uuid()::text, 'baseline', NOW(), $1, NULL, NULL, NOW(), 1)`,
      [name]
    );
    if (res.rowCount > 0) {
      console.log(`  ✓ Inserted: ${name}`);
      inserted++;
    }
  }

  const count = await client.query('SELECT COUNT(*) FROM "_prisma_migrations"');
  console.log(`\nDone! Inserted: ${inserted}, Skipped: ${skipped}`);
  console.log(`Total rows in _prisma_migrations: ${count.rows[0].count}`);
  await client.end();
}

run().catch(err => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
