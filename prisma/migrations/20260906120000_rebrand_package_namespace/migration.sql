-- Bring every built-in inspection-template package id onto the `wrms/`
-- namespace.
--
-- `packageId` is the identity of a built-in checklist. It is what lets the
-- library recognise a template a workshop has renamed, and tell an update from
-- a duplicate:
--
--   const installedIds = new Set(existing.map((t) => t.packageId))
--   ... !installedIds.has(presetPackageId(preset))
--
-- Earlier builds wrote built-in ids under other namespaces (including
-- 'WRMS Pro/<slug>', with a space). The code generates 'wrms/<slug>', so on a
-- database carrying any other prefix every built-in template read as *not
-- installed* -- the library offered checklists the workshop already had, and
-- only the name check stopped it creating duplicates.
--
-- Lowercase, no space: this is an identifier namespace, not a display name.
--
-- Only built-in rows are touched, and only the prefix changes: the slug after
-- the first '/' is kept.

UPDATE "inspection_templates"
   SET "packageId" = 'wrms/' || substring("packageId" from position('/' in "packageId") + 1)
 WHERE "packageSource" = 'builtin'
   AND "packageId" LIKE '%/%'
   AND "packageId" NOT LIKE 'wrms/%';

-- Idempotent by construction: a rewritten id starts with 'wrms/' and is not
-- matched again, so re-running this changes nothing.
