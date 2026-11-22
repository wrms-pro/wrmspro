# Database Model Reconciliation and Architecture Consolidation Policy

## Status
Accepted & Ratified for Production Release (ADR-039 / Amendment A3)

---

## 1. Executive Summary & Inventory Reconciliation
During the initial module parity audit between WRMS Pro and TorqVoice (ELv2), 37 missing or partial features were identified. Rather than mechanically dumping 37 relational tables into PostgreSQL—which would inflate table counts, degrade connection pool performance, and introduce schema sprawl—WRMS Pro executed a disciplined schema engineering strategy:

1. **7 Owner-Approved Exclusions**:
   - `torqvoice-codes`: Proprietary vendor API (re-branded to standard SAE J2012 / ISO DTC).
   - `Vipps`: Norwegian domestic mobile payment gateway.
   - `Fiken`: Norwegian accounting platform (replaced by Xero; MYOB proposed for future).
   - `Paystack`: African payment gateway.
   - `Local-Folder Backup`: Deprecated insecure local filesystem storage (replaced by encrypted AWS S3/Cloudflare R2, ADR-040).
   - `App-Setup Wizard`: First-run wizard not required in multi-tenant SaaS architecture.
   - `Marine Terminology`: Explicitly excised (hulls, outboards, moorings) to maintain 100% automotive workshop focus.

2. **17 Dedicated Multi-Tenant Relational Tables**:
   High-write, queryable, or customer-facing domain entities are granted dedicated PostgreSQL tables, protected by strict Row-Level Security (`wrms_app` least privilege) and tenant foreign keys:
   - `work_order_statuses` (Custom statuses organized under 3 macro stages)
   - `workshop_closures` (Holiday & emergency closures)
   - `technician_absences` (Leave, sick days, training)
   - `warranty_claims` (Australian Consumer Law statutory warranty tracking)
   - `condition_marks` (Vehicle condition SVG marks)
   - `condition_mark_types` (Scratch, dent, paint chip definitions)
   - `fault_codes` (OBD-II / ISO standard diagnostic codes)
   - `hub_meters` (Heavy-vehicle hub odometer tracking with concurrency locks)
   - `equipment` (Workshop diagnostic scanners, hoists, tools)
   - `document_designs` (Custom quote & invoice template styling)
   - `realtime_activities` (Operational event streaming bus)
   - `backup_destinations` (S3/R2 remote backup target configs)
   - `backup_runs` (Execution history, checksums, and audit logs)
   - `reminder_campaigns` (Automated 24h & 2h service booking reminders)
   - `import_batches` (Audit and rollback tracking for CSV/XLSX imports)
   - `technician_login_codes` (Salted & hashed PINs for floor kiosk tablets)
   - `customer_signatures` (Sign-on-glass authorization captures)

3. **Consolidation into `app_settings`**:
   Low-write, bounded workshop configuration settings are consolidated into the existing tenant-scoped `app_settings` table (`key`, `value`, `organizationId`).

---

## 2. Consolidation Policy: High-Write vs. Bounded Configuration

| Data Pattern | Storage Strategy | Model Target | Rationale |
| :--- | :--- | :--- | :--- |
| **Growing / High-Write Data** | Dedicated Relational Table | `realtime_activities`, `backup_runs`, `import_batches`, `condition_marks` | Requires database indexes, strict RLS, cursor pagination (`take`/`skip`), and high-frequency writes without locking unrelated tenant config. |
| **Bounded Configuration** | Consolidated Key-Value | `app_settings` | Bounded size, infrequently mutated, read-cached in application memory. |

### Strict Bounds on `app_settings`:
`app_settings` holds **ONLY** bounded operational parameters:
- **OAuth Connections**: Encrypted token sets for Xero, PayPal, Zoho Books, and Meta WhatsApp (1 connection per provider per workshop).
- **Opening Hours**: 7-day weekly schedule JSON (bounded to exactly 7 days).
- **Public Holidays**: Cached Australian state statutory holidays (capped at 50 holidays per year).
- **Localization**: Workshop timezone (`Australia/Sydney` etc.), default country code (`+61`), and currency code (`AUD`).

---

## 3. Single-Connection OAuth Storage & Connection-Scoped Locking

### Architectural Invariant
Australian workshops maintain at most one active integration connection per external service (one Xero tenant, one PayPal merchant ID, one Zoho organisation, one WhatsApp Cloud API number). Storing these in `app_settings` avoids multi-table joins while keeping credentials isolated per tenant.

### Connection-Scoped Mutex Locking
To prevent race conditions during OAuth 2.0 token refreshes (e.g. concurrent serverless Lambdas invoking Xero simultaneously):
1. The refresh adapter takes an exclusive lock scoped **strictly to that provider's setting key** (e.g. `SELECT * FROM app_settings WHERE organization_id = :orgId AND key = 'xero.oauth' FOR UPDATE`).
2. Only the Lambda executing the refresh holds the lock; all other requests await the fresh token or read the unexpired cache.
3. **Zero Organization Serialization**: Refreshing Xero never locks PayPal or general workshop settings.

---

## 4. Secret Masking & Safe Restore Policy

### Export Masking Invariant
When an organization creates or downloads a system backup (via `BackupRun` or S3 archive):
- All sensitive credentials—including `clientSecret`, `accessToken`, `refreshToken`, `webhookSecret`, `apiKey`, and `smtpPassword`—are replaced with `••••••••`.
- Plaintext secrets are **NEVER** written to disk or included in downloadable archives.

### Restore Preservation Invariant
When restoring a workshop database from a backup file:
1. The restore parser inspects incoming setting rows.
2. If a value equals `••••••••` (or contains masked tokens), the restore engine **preserves the existing secret** in the database.
3. This prevents restoring an older backup from wiping valid API keys or bricking active third-party accounting connections.
