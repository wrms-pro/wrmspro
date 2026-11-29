-- ==============================================================================
-- WRMS PRO: Targeted Fail-Closed Demo Workshop Rename
-- Updates demo workshop name from "WRMS Pro Auto Care" to "Demo WRMS Pro Workshop"
-- STRICTLY PRESERVES all IDs, user accounts, customer data, and relationships.
-- ==============================================================================

BEGIN;

-- Safety check: Verify the demo tenant exists with the expected ID and slug
DO $$
DECLARE
    demo_count INT;
BEGIN
    SELECT COUNT(*) INTO demo_count
    FROM "Organization"
    WHERE "id" = 'cmmh0vczm0000oiyan37vuyqf' AND "portalSlug" = 'wrms-pro';

    IF demo_count <> 1 THEN
        RAISE EXCEPTION 'SAFETY ABORT: Demo organization cmmh0vczm0000oiyan37vuyqf was not uniquely identified!';
    END IF;
END $$;

-- 1. Update the Organization name for the demo tenant only
UPDATE "Organization"
SET "name" = 'Demo WRMS Pro Workshop',
    "updatedAt" = NOW()
WHERE "id" = 'cmmh0vczm0000oiyan37vuyqf'
  AND "portalSlug" = 'wrms-pro';

-- 2. Update the workshop.name setting for the demo tenant only
UPDATE "AppSetting"
SET "value" = 'Demo WRMS Pro Workshop',
    "updatedAt" = NOW()
WHERE "organizationId" = 'cmmh0vczm0000oiyan37vuyqf'
  AND "key" = 'workshop.name';

-- 3. Update the portal.description setting if it contains the old name
UPDATE "AppSetting"
SET "value" = 'Welcome to Demo WRMS Pro Workshop Customer Portal. View service history, track repair progress, approve quotes, and manage stored tyres.',
    "updatedAt" = NOW()
WHERE "organizationId" = 'cmmh0vczm0000oiyan37vuyqf'
  AND "key" = 'portal.description';

COMMIT;
