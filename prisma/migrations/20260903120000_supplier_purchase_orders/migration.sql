-- Migration: 20260903120000_supplier_purchase_orders
--
-- Phase 4: Supplier Management
--
-- 1. Create the suppliers table (replaces the 4 free-text fields on inventory_parts)
-- 2. Create purchase_orders and purchase_order_lines tables
-- 3. Add supplierId FK to inventory_parts
-- 4. Backfill: convert existing supplier text into Supplier rows and link parts
-- 5. Drop the four old free-text columns
--
-- The backfill groups all parts by (organizationId, supplier-name-normalised),
-- creates one Supplier row per group, then links every part in that group to it.
-- Parts with no supplier text are left with supplierId = NULL.

-- ─── 1. Suppliers ────────────────────────────────────────────────────────────

CREATE TABLE "suppliers" (
  "id"            TEXT        NOT NULL PRIMARY KEY,
  "name"          TEXT        NOT NULL,
  "contactName"   TEXT,
  "phone"         TEXT,
  "email"         TEXT,
  "website"       TEXT,
  "address"       TEXT,
  "notes"         TEXT,
  "isArchived"    BOOLEAN     NOT NULL DEFAULT false,
  "organizationId" TEXT       NOT NULL,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT now(),
  "updatedAt"     TIMESTAMP(3) NOT NULL,

  CONSTRAINT "suppliers_organizationId_fkey"
    FOREIGN KEY ("organizationId")
    REFERENCES "organizations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "suppliers_organizationId_idx" ON "suppliers"("organizationId");
CREATE UNIQUE INDEX "suppliers_organizationId_name_key" ON "suppliers"("organizationId", "name");

-- ─── 2. Purchase Orders ───────────────────────────────────────────────────────

CREATE TABLE "purchase_orders" (
  "id"             TEXT        NOT NULL PRIMARY KEY,
  "poNumber"       TEXT,
  "status"         TEXT        NOT NULL DEFAULT 'draft',
  "notes"          TEXT,
  "subtotal"       DECIMAL(19,4) NOT NULL DEFAULT 0,
  "taxAmount"      DECIMAL(19,4) NOT NULL DEFAULT 0,
  "totalAmount"    DECIMAL(19,4) NOT NULL DEFAULT 0,
  "orderedAt"      TIMESTAMP(3),
  "expectedAt"     TIMESTAMP(3),
  "receivedAt"     TIMESTAMP(3),
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT now(),
  "updatedAt"      TIMESTAMP(3) NOT NULL,
  "supplierId"     TEXT        NOT NULL,
  "organizationId" TEXT        NOT NULL,

  CONSTRAINT "purchase_orders_supplierId_fkey"
    FOREIGN KEY ("supplierId")
    REFERENCES "suppliers"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "purchase_orders_organizationId_fkey"
    FOREIGN KEY ("organizationId")
    REFERENCES "organizations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "purchase_orders_organizationId_idx" ON "purchase_orders"("organizationId");
CREATE INDEX "purchase_orders_supplierId_idx"     ON "purchase_orders"("supplierId");

-- ─── 3. Purchase Order Lines ──────────────────────────────────────────────────

CREATE TABLE "purchase_order_lines" (
  "id"              TEXT          NOT NULL PRIMARY KEY,
  "description"     TEXT          NOT NULL,
  "quantity"        DECIMAL(19,4) NOT NULL,
  "unitCost"        DECIMAL(19,4) NOT NULL,
  "lineTotal"       DECIMAL(19,4) NOT NULL,
  "receivedQty"     DECIMAL(19,4) NOT NULL DEFAULT 0,
  "purchaseOrderId" TEXT          NOT NULL,
  "inventoryPartId" TEXT,

  CONSTRAINT "purchase_order_lines_purchaseOrderId_fkey"
    FOREIGN KEY ("purchaseOrderId")
    REFERENCES "purchase_orders"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,

  CONSTRAINT "purchase_order_lines_inventoryPartId_fkey"
    FOREIGN KEY ("inventoryPartId")
    REFERENCES "inventory_parts"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "purchase_order_lines_purchaseOrderId_idx" ON "purchase_order_lines"("purchaseOrderId");
CREATE INDEX "purchase_order_lines_inventoryPartId_idx" ON "purchase_order_lines"("inventoryPartId");

-- ─── 4. Add supplierId FK to inventory_parts ──────────────────────────────────

ALTER TABLE "inventory_parts"
  ADD COLUMN "supplierId" TEXT;

ALTER TABLE "inventory_parts"
  ADD CONSTRAINT "inventory_parts_supplierId_fkey"
    FOREIGN KEY ("supplierId")
    REFERENCES "suppliers"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "inventory_parts_supplierId_idx" ON "inventory_parts"("supplierId");

-- ─── 5. Backfill: convert supplier text → Supplier rows ───────────────────────
--
-- For each distinct (organizationId, TRIM(supplier)) pair where supplier is
-- non-empty, create one Supplier row and link all matching parts to it.
-- Parts with a non-empty supplierPhone/Email/Url but no supplier name are also
-- picked up: we use 'Unknown Supplier' as the name so no data is silently lost.

DO $$
DECLARE
  r RECORD;
  new_supplier_id TEXT;
BEGIN
  FOR r IN
    SELECT DISTINCT
      "organizationId",
      COALESCE(NULLIF(TRIM("supplier"), ''), 'Unknown Supplier') AS supplier_name,
      MIN("supplierPhone") AS phone,
      MIN("supplierEmail") AS email,
      MIN("supplierUrl")   AS website
    FROM "inventory_parts"
    WHERE TRIM(COALESCE("supplier", '')) <> ''
       OR TRIM(COALESCE("supplierPhone", '')) <> ''
       OR TRIM(COALESCE("supplierEmail", '')) <> ''
       OR TRIM(COALESCE("supplierUrl",   '')) <> ''
    GROUP BY "organizationId",
             COALESCE(NULLIF(TRIM("supplier"), ''), 'Unknown Supplier')
  LOOP
    -- Use gen_random_uuid() for portability; cuid() is not a Postgres function.
    -- Prisma will regenerate IDs on future creates; this is a one-time backfill.
    new_supplier_id := gen_random_uuid()::TEXT;

    INSERT INTO "suppliers" ("id", "name", "phone", "email", "website", "organizationId", "updatedAt")
    VALUES (
      new_supplier_id,
      r.supplier_name,
      NULLIF(TRIM(COALESCE(r.phone,   '')), ''),
      NULLIF(TRIM(COALESCE(r.email,   '')), ''),
      NULLIF(TRIM(COALESCE(r.website, '')), ''),
      r."organizationId",
      now()
    )
    ON CONFLICT ("organizationId", "name") DO UPDATE
      SET "phone"   = EXCLUDED."phone",
          "email"   = EXCLUDED."email",
          "website" = EXCLUDED."website"
    RETURNING "id" INTO new_supplier_id;

    UPDATE "inventory_parts"
    SET "supplierId" = new_supplier_id
    WHERE "organizationId" = r."organizationId"
      AND COALESCE(NULLIF(TRIM("supplier"), ''), 'Unknown Supplier') = r.supplier_name
      AND (
        TRIM(COALESCE("supplier", '')) <> ''
        OR TRIM(COALESCE("supplierPhone", '')) <> ''
        OR TRIM(COALESCE("supplierEmail", '')) <> ''
        OR TRIM(COALESCE("supplierUrl",   '')) <> ''
      );
  END LOOP;
END $$;

-- ─── 6. Drop the four old free-text supplier columns ──────────────────────────

ALTER TABLE "inventory_parts"
  DROP COLUMN IF EXISTS "supplier",
  DROP COLUMN IF EXISTS "supplierPhone",
  DROP COLUMN IF EXISTS "supplierEmail",
  DROP COLUMN IF EXISTS "supplierUrl";
