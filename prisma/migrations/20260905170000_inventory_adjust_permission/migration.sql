-- `adjust inventory`: a new permission that must not take anything away.
--
-- Adjusting stock -- a stocktake correction, damage, a miscount -- used to
-- require `update inventory`, the same tick as renaming a part or changing its
-- price. Those are different powers: one changes how a part is described, the
-- other changes an asset, and writing off stock is exactly what a workshop
-- wants kept away from whoever tidies up descriptions. So `adjustInventoryStock`
-- now requires its own action.
--
-- On its own that would silently remove an ability every existing role has,
-- and the first symptom would be the barcode scan-to-receive flow answering
-- "forbidden" on a shop floor. So every role that can edit inventory today is
-- granted the new permission here.
--
-- **This preserves current behaviour; it does not tighten anything.** The
-- separation only becomes real when an administrator unticks "Adjust stock"
-- for the roles that should not have it, which is a workshop's decision about
-- its own staff and not something a migration should make for them. The tick
-- now exists to be unticked, which it did not before.
--
-- Owners and admins are unaffected either way: they bypass the permission
-- table entirely (see resolveAuthorization), as do members with no custom role
-- while UNASSIGNED_MEMBER_ACCESS is 'full'.

INSERT INTO "permissions" ("id", "action", "subject", "roleId")
SELECT gen_random_uuid()::text, 'adjust', 'inventory', p."roleId"
  FROM "permissions" p
 WHERE p."action" = 'update'
   AND p."subject" = 'inventory'
-- Idempotent: @@unique([roleId, action, subject]) backs this, so re-running the
-- migration against a database that already has the rows is a no-op rather
-- than a duplicate-key failure.
ON CONFLICT ("roleId", "action", "subject") DO NOTHING;
