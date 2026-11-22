# ADR-040: Encrypted Remote S3 Backups & In-App Restoration Rehearsal

## Status
Accepted

## Context
Automotive workshop data contains sensitive customer PII, vehicle registration histories, diagnostic reports, and financial invoices. In older systems, a "Local Folder" backup was offered for self-hosted Docker containers, saving backups to the host filesystem.

On AWS Amplify Lambda:
1. Local disk storage (`/tmp`) is strictly ephemeral and discarded when Lambda containers recycle. Writing backups to local disk creates a false illusion of data safety, risking catastrophic data loss. (Exclusion #5).
2. Australian privacy principles and enterprise SaaS security require database backups to be encrypted at rest and stored in customer-controlled or dedicated remote object storage (AWS S3, Cloudflare R2, MinIO).
3. Backups that cannot be rehearsed are untested liabilities. Workshops require an in-app restoration rehearsal flow where a backup copy can be validated and inspected in a sandbox without destroying or corrupting live production data.

## Decision
1. **S3-Compatible Remote Backup Destinations (`BackupDestination`)**:
   - Support standard S3-compatible remote storage (AWS S3, Cloudflare R2, MinIO).
   - Tenant-scoped credentials stored securely with AES-256-GCM envelope encryption.
2. **Client-Side / Streamed Streaming Encryption**:
   - Backups are encrypted using AES-256-GCM before transmission to the remote destination bucket.
   - Each backup run creates a tracked `BackupRun` record with status (`running`, `completed`, `failed`), checksum (SHA-256), byte size, and duration.
3. **Scheduled Automated Backup Runs (`backup-runs` cron)**:
   - A distributed leased cron job (`backup-runs.ts`) executes scheduled backups (daily/weekly) adhering to tenant retention limits.
4. **Restoration Rehearsal Copy**:
   - The restore rehearsal feature imports a backup into a validated sandbox schema or dry-run parser, verifying table row counts, relational integrity, and foreign keys without modifying live workshop tables.

## Consequences
- Complete elimination of ephemeral local folder risks.
- Enterprise-grade encrypted offsite storage under workshop ownership.
- Multi-tenant isolation guaranteed via PostgreSQL RLS on `BackupDestination` and `BackupRun`.
