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
> The import runs inside a `withTenant` transaction, so every write declares the
> authenticated organisation, and every query it makes carries an
> `organizationId` filter. That is what stops an import reaching another
> tenant's rows today, and it is an application-level guarantee.
>
> It is **not yet** enforced by the database. The row-level security policies
> exist (`prisma/manual/row-level-security.sql`) and are verified in CI, but
> `DATABASE_URL` still points at the table owner, and an owner bypasses every
> policy unless `FORCE ROW LEVEL SECURITY` is set — which it is, in the policy
> file, once that file is applied and the application connects as the
> unprivileged role. ADR-013 and ADR-014 record what is still outstanding
> before that switch can be thrown.
>
> This note previously said RLS was enforced and that an import "cannot"
> overwrite another tenant's data. The first half was untrue and the second was
> true for a different reason than the one given.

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

## 4. Is this procedure known to work?

Yes, for the `pg_dump` half, and it is re-proved on every pull request.

`scripts/backup-restore-drill.sh` runs in the database CI job as its last step:
it fingerprints the seeded database, takes a custom-format dump, **drops the
schema**, restores, and fails unless the result matches — row counts per table,
monetary totals summed as `numeric`, every row-level security policy, and every
table with `FORCE ROW LEVEL SECURITY` set.

Three of its checks exist because their absence would make the drill pass while
proving nothing:

- It refuses to run against an empty database. Restoring nothing compares equal
  to nothing.
- It refuses if the schema still has tables after the drop. A `DROP` that
  silently did nothing leaves the comparison trivially satisfied.
- It refuses a dump under 1 KB, which is what a failed backup looks like on
  disk.

It runs *after* the policies are applied, so the dump contains them. A restore
that returns every row and no policies looks like a complete success from the
counts alone and leaves every tenant readable by every other.

**What this does not prove.** It runs against seeded demo data on a throwaway
Postgres, not against production volumes, and it does not exercise the
application-level JSON export in section 1 — that path has its own coverage in
`src/__tests__/lib/backup-manifest.test.ts` and
`src/__tests__/features/tire-hotel/backup-coverage.test.ts`, both of which read
the export and import sources rather than running them. A restore rehearsal
against a production-sized dump is still outstanding, and is listed in
`docs/operations/known-limits.md`.

To run it yourself against a database you are willing to destroy:

```bash
DATABASE_URL=postgres://user:pass@localhost:5432/scratch bash scripts/backup-restore-drill.sh
```
