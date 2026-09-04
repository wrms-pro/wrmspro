# WRMS Pro Database Restore Procedure

WRMS Pro supports restoring data from two primary backup strategies: Application-level JSON exports and system-level PostgreSQL dumps.

## 1. Restoring Application-Level JSON Backups

WRMS Pro automatically exports tenant data in a structured JSON format (as defined in `src/lib/backup/manifest.ts`). This is the preferred method for restoring a specific tenant's data or migrating an organization between self-hosted instances.

### Process:
1. Ensure the target database is running and fully migrated (the `init-db.sh` script automatically applies all Prisma migrations on startup).
2. Log into the WRMS Pro portal as an administrator or the target organization owner.
3. Navigate to **Settings > Data**.
4. Use the **Import Data** section to upload the `.json` backup file.
5. The import endpoint (`src/app/api/protected/backup/import/route.ts`) will parse the manifest, map the internal references, and insert the rows in a transaction.

> [!IMPORTANT]
> Because WRMS Pro enforces Row-Level Security (RLS), the import process runs within the context of the currently authenticated tenant. It cannot accidentally overwrite data belonging to other tenants.

## 2. Restoring Full PostgreSQL Database Dumps

For disaster recovery, system-level `pg_dump` backups capture the entire state of the database, including all tenants, the schema, and the Prisma migration history.

### Process:
If the database container is completely lost or corrupted, you can restore from a `.sql` or `.custom` pg_dump file.

1. **Stop the Application**
   Ensure the application server is not running to avoid race conditions or dirty writes during the restore:
   ```bash
   docker-compose stop web
   ```

2. **Recreate the Database Container (If Necessary)**
   If starting from scratch, allow `docker-compose` to spin up a fresh PostgreSQL instance. Do **not** let `init-db.sh` run the Prisma migrations, as the SQL dump already contains the schema and the `_prisma_migrations` table.

3. **Restore the Dump**
   Run `pg_restore` (for custom format) or `psql` (for plain SQL):
   ```bash
   # For plain SQL dumps:
   docker exec -i wrms_db psql -U wrms -d wrms < backup.sql
   
   # For custom format dumps:
   docker exec -i wrms_db pg_restore -U wrms -d wrms -1 backup.custom
   ```

4. **Restart the Application**
   Once the database is restored, restart the WRMS Pro application:
   ```bash
   docker-compose start web
   ```
   
   The `init-db.sh` script will run upon boot, detect the existing `_prisma_migrations` table, verify the checksums, and start the application cleanly.

## 3. Handling Legacy Database Imports
When importing from older instances, `init-db.sh` has a fallback:
If it detects an existing DB without a migration history (e.g. from an old `db push` deployment), it manually creates the `_prisma_migrations` table and applies the `0_init` baseline migration, ensuring that Prisma can safely resume management of the schema.
