-- Migration: 20260905140000_price_lists
--
-- Phase 3: per-customer pricing (requirement 53).
--
-- Two tables and one column. `price_lists` holds the terms a fleet or trade
-- account buys on; `price_list_items` holds the rarer case of a contract that
-- names a fixed price for one part. `customers.priceListId` says which list a
-- customer is on, and NULL -- the default for every existing row -- means the
-- workshop's normal prices, which is exactly what they had before.
--
-- No backfill. There is nothing to migrate: this is new behaviour, and every
-- customer starts where they already were.
--
-- ON DELETE is deliberately different in the two directions:
--   customers.priceListId  SET NULL -- deleting a list must not delete customers
--   price_list_items       CASCADE  -- an item has no meaning without its list

CREATE TABLE "price_lists" (
  "id"                   TEXT           NOT NULL PRIMARY KEY,
  "name"                 TEXT           NOT NULL,
  "partsDiscountPercent" DECIMAL(19,4)  NOT NULL DEFAULT 0,
  "laborRate"            DECIMAL(19,4),
  "notes"                TEXT,
  "createdAt"            TIMESTAMP(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"            TIMESTAMP(3)   NOT NULL,
  "organizationId"       TEXT           NOT NULL,

  CONSTRAINT "price_lists_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "price_lists_organizationId_name_key"
  ON "price_lists" ("organizationId", "name");
CREATE INDEX "price_lists_organizationId_idx" ON "price_lists" ("organizationId");

CREATE TABLE "price_list_items" (
  "id"              TEXT          NOT NULL PRIMARY KEY,
  "unitPrice"       DECIMAL(19,4) NOT NULL,
  "priceListId"     TEXT          NOT NULL,
  "inventoryPartId" TEXT          NOT NULL,
  "createdAt"       TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3)  NOT NULL,

  CONSTRAINT "price_list_items_priceListId_fkey"
    FOREIGN KEY ("priceListId") REFERENCES "price_lists"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "price_list_items_inventoryPartId_fkey"
    FOREIGN KEY ("inventoryPartId") REFERENCES "inventory_parts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

-- One price per part per list. Two rows for the same part would make the
-- resolved price depend on row order, which is the kind of pricing bug that
-- bills correctly all week and wrongly on Friday.
CREATE UNIQUE INDEX "price_list_items_priceListId_inventoryPartId_key"
  ON "price_list_items" ("priceListId", "inventoryPartId");
CREATE INDEX "price_list_items_inventoryPartId_idx"
  ON "price_list_items" ("inventoryPartId");

ALTER TABLE "customers" ADD COLUMN "priceListId" TEXT;
ALTER TABLE "customers" ADD CONSTRAINT "customers_priceListId_fkey"
  FOREIGN KEY ("priceListId") REFERENCES "price_lists"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "customers_priceListId_idx" ON "customers" ("priceListId");
