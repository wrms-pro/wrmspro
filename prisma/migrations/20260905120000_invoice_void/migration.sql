-- Migration: 20260905120000_invoice_void
--
-- Phase 3: void and reversal semantics for invoices.
--
-- An invoice that was raised in error cannot simply be deleted. The number it
-- consumed has been quoted to a customer and, in most jurisdictions, has to
-- stay accounted for -- a gap in an invoice sequence is the thing an auditor
-- asks about. So voiding marks the row, keeps the number, and stops the
-- document being treated as owed.
--
-- Three columns, no new table:
--
--   voidedAt      when it was voided; NULL means it was not
--   voidReason    why, in the words of whoever did it. Required by the action.
--   voidedBy      the user id, denormalised rather than a foreign key, so a
--                 deleted staff account does not take the reason with it or
--                 block the delete. The audit log holds the same fact with
--                 more context; this one survives audit retention.
--
-- `status` already exists and already defaults to 'draft'. Voiding sets it to
-- 'void'. No backfill: every existing invoice is un-voided, which is what the
-- NULL default already says.

ALTER TABLE "invoices" ADD COLUMN "voidedAt"   TIMESTAMP(3);
ALTER TABLE "invoices" ADD COLUMN "voidReason" TEXT;
ALTER TABLE "invoices" ADD COLUMN "voidedBy"   TEXT;

-- Listing voided invoices for a workshop is a reporting question ("what did we
-- write off this quarter"), so it gets an index rather than a sequential scan
-- over every invoice the workshop has ever raised.
CREATE INDEX "invoices_organizationId_voidedAt_idx"
  ON "invoices" ("organizationId", "voidedAt");
