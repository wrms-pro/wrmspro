const { Client } = require('pg');

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL || 'postgresql://wrms:wrms@127.0.0.1:5432/wrms?schema=public',
  });

  await client.connect();

  const sql = `
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'wrms_app') THEN
        CREATE ROLE wrms_app LOGIN PASSWORD 'wrms_app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
      END IF;
    END
    $$;
    GRANT USAGE ON SCHEMA public TO wrms_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wrms_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO wrms_app;
  `;

  try {
    await client.query(sql);
    console.log('Role wrms_app created and privileges granted.');
  } catch (e) {
    console.error('Error creating role:', e);
  } finally {
    await client.end();
  }
}

main();
