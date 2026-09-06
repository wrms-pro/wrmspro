-- Rebrand the inspection-template package namespace, and fix the mismatch the
-- partial rebrand left behind.
--
-- `packageId` is the identity of a built-in checklist. It is what lets the
-- library recognise a template a workshop has renamed, and tell an update from
-- a duplicate:
--
--   const installedIds = new Set(existing.map((t) => t.packageId))
--   ... !installedIds.has(presetPackageId(preset))
--
-- Two different values have been written into that column over time:
--
--   'torqvoice/<slug>'  by 20260815200000_inspection_template_provenance
--   'WRMS Pro/<slug>'   by the code, after PRESET_NAMESPACE was renamed and
--                       the stored rows were not
--
-- The code now generates 'wrms/<slug>', and neither stored form matches it. On
-- any database carrying either, every built-in template reads as *not
-- installed* — so the library offers to install checklists the workshop
-- already has, and only the name check stops it creating duplicates. Rename a
-- template and that check stops too.
--
-- Lowercase, no space: this is an identifier namespace, not a display name.
-- 'WRMS Pro/eu-roadworthiness' put a space in a package id that gets compared,
-- logged and exported.
--
-- Written as a rewrite rather than by editing the 20260815 migration, which
-- has been applied to real databases: changing an applied migration invalidates
-- its checksum and `migrate deploy` refuses to run at all.

UPDATE "inspection_templates"
   SET "packageId" = 'wrms/' || substring("packageId" from 11)
 WHERE "packageId" LIKE 'torqvoice/%';

UPDATE "inspection_templates"
   SET "packageId" = 'wrms/' || substring("packageId" from 10)
 WHERE "packageId" LIKE 'WRMS Pro/%';

-- Idempotent by construction: neither pattern matches 'wrms/...', so re-running
-- this changes nothing.
