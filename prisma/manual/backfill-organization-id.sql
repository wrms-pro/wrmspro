-- Backfill the nine nullable organizationId columns, then make eight of them
-- NOT NULL. audit_logs is backfilled where it can be and stays nullable -- the
-- reasons are at the end of stage 3, and the first of them is fatal rather than
-- stylistic.
--
-- NOT IN prisma/migrations, and deliberately in three separate stages. Stage 3
-- fails if stage 1 left anything behind, and a failing deploy is a bad way to
-- discover that some rows cannot be attributed to an organisation.
--
--
-- WHY THESE NINE
--
-- Of 75 models, 32 require organizationId, 34 have none (they are reached
-- through a parent), and these 9 allow NULL:
--
--   customers, vehicles, service_records, quotes, reminders,
--   inventory_parts, app_settings, custom_field_definitions, audit_logs
--
-- They are the oldest entities in the schema. Every one still carries a
-- `userId`, which is the single-tenant heritage showing through: rows belonged
-- to a *user* before organisations existed. A nullable tenant column means the
-- database cannot enforce what the application spends 745 query filters trying
-- to, and it is what blocks row-level security -- a policy comparing
-- organizationId against a session variable has nothing to compare when the
-- value is NULL.
--
-- A NULL row is also invisible today: every application query filters on
-- organizationId, so nothing with a NULL is reachable through the product.
-- These rows are orphans, not live data. That makes attributing them safe to
-- get wrong in only one direction -- attaching an orphan to the wrong workshop
-- would make it visible to that workshop, which is a tenancy breach. Hence the
-- ordering below: derive from a parent record wherever one exists, and fall
-- back to the owning user only when that user belongs to exactly one
-- organisation.
--
--
-- ============================================================================
-- STAGE 0 -- COUNT WHAT IS THERE. Run this first, on a replica if you have one.
-- ============================================================================
--
--   SELECT 'customers'                AS t, COUNT(*) FROM customers                 WHERE "organizationId" IS NULL
--   UNION ALL SELECT 'vehicles',                COUNT(*) FROM vehicles                  WHERE "organizationId" IS NULL
--   UNION ALL SELECT 'service_records',         COUNT(*) FROM service_records           WHERE "organizationId" IS NULL
--   UNION ALL SELECT 'quotes',                  COUNT(*) FROM quotes                    WHERE "organizationId" IS NULL
--   UNION ALL SELECT 'reminders',               COUNT(*) FROM reminders                 WHERE "organizationId" IS NULL
--   UNION ALL SELECT 'inventory_parts',         COUNT(*) FROM inventory_parts           WHERE "organizationId" IS NULL
--   UNION ALL SELECT 'app_settings',            COUNT(*) FROM app_settings              WHERE "organizationId" IS NULL
--   UNION ALL SELECT 'custom_field_definitions',COUNT(*) FROM custom_field_definitions  WHERE "organizationId" IS NULL
--   UNION ALL SELECT 'audit_logs',              COUNT(*) FROM audit_logs                WHERE "organizationId" IS NULL;
--
-- All zeroes means the data is already clean and you can skip to stage 3.
--
--
-- ============================================================================
-- STAGE 1 -- BACKFILL. Idempotent: every statement is a no-op on a clean table.
-- ============================================================================

BEGIN;

-- Users who belong to exactly one organisation. A multi-org user's orphan rows
-- cannot be attributed this way and are deliberately left for stage 2.
CREATE TEMP TABLE sole_org AS
SELECT "userId", MIN("organizationId") AS "organizationId"
FROM organization_members
GROUP BY "userId"
HAVING COUNT(*) = 1;

-- --- 1a. Roots: nothing to inherit from, so the owning user decides. --------

UPDATE customers c
   SET "organizationId" = s."organizationId"
  FROM sole_org s
 WHERE c."organizationId" IS NULL AND c."userId" = s."userId";

UPDATE inventory_parts p
   SET "organizationId" = s."organizationId"
  FROM sole_org s
 WHERE p."organizationId" IS NULL AND p."userId" = s."userId";

UPDATE app_settings a
   SET "organizationId" = s."organizationId"
  FROM sole_org s
 WHERE a."organizationId" IS NULL AND a."userId" = s."userId";

UPDATE custom_field_definitions d
   SET "organizationId" = s."organizationId"
  FROM sole_org s
 WHERE d."organizationId" IS NULL AND d."userId" = s."userId";

UPDATE audit_logs l
   SET "organizationId" = s."organizationId"
  FROM sole_org s
 WHERE l."organizationId" IS NULL AND l."userId" = s."userId";

-- --- 1b. Vehicles inherit from their customer, then fall back to the user. --

UPDATE vehicles v
   SET "organizationId" = c."organizationId"
  FROM customers c
 WHERE v."organizationId" IS NULL
   AND v."customerId" = c."id"
   AND c."organizationId" IS NOT NULL;

UPDATE vehicles v
   SET "organizationId" = s."organizationId"
  FROM sole_org s
 WHERE v."organizationId" IS NULL AND v."userId" = s."userId";

-- --- 1c. Children of a vehicle or customer. --------------------------------
--
-- service_records has no userId at all, so a job whose vehicle and customer are
-- both unattributable stays NULL and is reported in stage 2. That is correct:
-- guessing an organisation for an invoice is worse than refusing to.

UPDATE service_records r
   SET "organizationId" = v."organizationId"
  FROM vehicles v
 WHERE r."organizationId" IS NULL
   AND r."vehicleId" = v."id"
   AND v."organizationId" IS NOT NULL;

UPDATE service_records r
   SET "organizationId" = c."organizationId"
  FROM customers c
 WHERE r."organizationId" IS NULL
   AND r."customerId" = c."id"
   AND c."organizationId" IS NOT NULL;

UPDATE quotes q
   SET "organizationId" = v."organizationId"
  FROM vehicles v
 WHERE q."organizationId" IS NULL
   AND q."vehicleId" = v."id"
   AND v."organizationId" IS NOT NULL;

UPDATE quotes q
   SET "organizationId" = c."organizationId"
  FROM customers c
 WHERE q."organizationId" IS NULL
   AND q."customerId" = c."id"
   AND c."organizationId" IS NOT NULL;

UPDATE quotes q
   SET "organizationId" = s."organizationId"
  FROM sole_org s
 WHERE q."organizationId" IS NULL AND q."userId" = s."userId";

UPDATE reminders m
   SET "organizationId" = v."organizationId"
  FROM vehicles v
 WHERE m."organizationId" IS NULL
   AND m."vehicleId" = v."id"
   AND v."organizationId" IS NOT NULL;

UPDATE reminders m
   SET "organizationId" = c."organizationId"
  FROM customers c
 WHERE m."organizationId" IS NULL
   AND m."customerId" = c."id"
   AND c."organizationId" IS NOT NULL;

COMMIT;


-- ============================================================================
-- STAGE 2 -- WHAT IS LEFT. Re-run the stage 0 query.
-- ============================================================================
--
-- Anything still NULL is one of:
--
--   * owned by a user who belongs to more than one organisation, so the row
--     cannot be attributed without knowing which;
--   * a service_record or reminder whose vehicle and customer are both NULL
--     themselves;
--   * an audit_log with no userId (system-generated before organisations).
--
-- These need a decision, not a query. For each, either attribute it by hand
-- after establishing where it belongs, or delete it -- remembering that these
-- rows are already invisible to the product, so deleting an orphan customer
-- removes nothing anyone can currently see. Read the row before deciding; an
-- orphaned service_record may still carry an invoice number and a total.
--
-- Do not attribute an orphan by guessing. Attaching it to the wrong workshop
-- makes another tenant's data visible, which is worse than leaving it NULL.


-- ============================================================================
-- STAGE 3 -- ENFORCE. Only when stage 0 returns all zeroes.
-- ============================================================================
--
-- SET NOT NULL takes an ACCESS EXCLUSIVE lock and scans each table to verify.
-- On the stated scale (under ~10k invoices) that is brief, but it is a
-- maintenance-window operation, not an online one.
--
-- schema.prisma must change in the same release -- `organizationId String?`
-- becomes `organizationId String` on all nine models -- or the next
-- `prisma migrate dev` will generate a migration undoing this.

BEGIN;

ALTER TABLE customers                ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE vehicles                 ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE service_records          ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE quotes                   ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE reminders                ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE inventory_parts          ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE app_settings             ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE custom_field_definitions ALTER COLUMN "organizationId" SET NOT NULL;

-- audit_logs is NOT in this list, and must not be added to it. See below.

COMMIT;


-- ============================================================================
-- WHY audit_logs STAYS NULLABLE -- eight columns here, not nine
-- ============================================================================
--
-- 1. IT WOULD MAKE ORGANISATIONS UNDELETABLE.
--
--    `AuditLog.organization` is declared `onDelete: SetNull`. A NOT NULL column
--    that a foreign key sets to NULL is a contradiction Postgres accepts at DDL
--    time and enforces at DELETE time:
--
--      CREATE TABLE logs (
--        "organizationId" text NOT NULL REFERENCES orgs(id) ON DELETE SET NULL
--      );
--      DELETE FROM orgs WHERE id = 'org-1';
--      ERROR:  null value in column "organizationId" violates not-null constraint
--      CONTEXT: UPDATE ONLY "logs" SET "organizationId" = NULL WHERE ...
--
--    Nothing would fail on deploy. It would fail the first time somebody
--    removed a workshop, months later, with an error naming a table they were
--    not touching.
--
-- 2. AUTHENTICATION EVENTS HAVE NO ORGANISATION.
--
--    `logAudit` stores `ctx.organizationId || null` (lib/audit.ts), and the auth
--    paths pass `membership?.organizationId ?? ''`. A failed login is the clear
--    case: the point of recording it is that the actor is not established, so
--    there is no membership to read a workshop from. On the seeded database
--    these are 10 of the 16 NULL rows -- all `auth.loginFailed`.
--
--    Attributing them would mean guessing, and a wrong guess writes another
--    workshop's name against a failed login attempt.
--
-- The consequence for row-level security: audit_logs cannot be protected by the
-- same policy shape as the other eight. Reading it has to stay a super-admin
-- and owner-scoped query in the application, which is what it already is.
--
-- `src/__tests__/lib/set-null-columns-are-nullable.test.ts` fails if this
-- column -- or any other cleared by a SetNull relation -- is made required.

-- With these NOT NULL, row-level security becomes expressible: a policy can
-- compare organizationId against a session variable and be certain there is
-- something to compare. That is the next step, and it needs application
-- plumbing to set the variable per transaction -- see ADR-001.
