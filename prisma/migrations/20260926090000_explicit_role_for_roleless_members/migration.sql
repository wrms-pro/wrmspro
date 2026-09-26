-- Members with no role stop getting full access (UNASSIGNED_MEMBER_ACCESS =
-- 'none'). Nobody may lose access on deploy, so before the rule changes every
-- workshop that has role-less members -- or pending invitations without a
-- role -- gets an explicit role holding every permission a role can hold, and
-- those members and invitations are assigned it. That is exactly the access
-- they had under the old default, now written down where an owner can see and
-- narrow it.
--
-- Additive: one role per affected workshop, its permission rows, and roleId
-- filled where it was null. Owners and admins are untouched -- their access
-- never depended on a role. Idempotent: ids derive from the organisation, so a
-- re-run inserts nothing twice.
--
-- Deliberately NOT an admin role (isAdmin = false). The old default let a
-- role-less member pass permission checks, but not the explicit owner/admin
-- checks around team and role management; an admin role would grant those.

INSERT INTO "roles" ("id", "name", "isAdmin", "organizationId", "createdAt", "updatedAt")
SELECT 'role_full_access_' || o."id", 'Full access (migrated)', false, o."id", now(), now()
FROM "organizations" o
WHERE EXISTS (
    SELECT 1 FROM "organization_members" m
    WHERE m."organizationId" = o."id" AND m."roleId" IS NULL AND m."role" NOT IN ('owner', 'admin')
  )
  OR EXISTS (
    SELECT 1 FROM "team_invitations" i
    WHERE i."organizationId" = o."id" AND i."roleId" IS NULL AND i."status" = 'pending'
      AND i."role" NOT IN ('owner', 'admin')
  )
ON CONFLICT DO NOTHING;

-- Every grantable (action, subject) pair in src/lib/permissions.ts
-- permissionGroups when this was written.
INSERT INTO "permissions" ("id", "action", "subject", "roleId")
SELECT r."id" || '_' || p.action || '_' || p.subject, p.action, p.subject, r."id"
FROM "roles" r
CROSS JOIN (VALUES
    ('read', 'dashboard'),
    ('create', 'vehicles'),
    ('read', 'vehicles'),
    ('update', 'vehicles'),
    ('delete', 'vehicles'),
    ('create', 'customers'),
    ('read', 'customers'),
    ('update', 'customers'),
    ('delete', 'customers'),
    ('create', 'work_orders'),
    ('read', 'work_orders'),
    ('update', 'work_orders'),
    ('delete', 'work_orders'),
    ('create', 'quotes'),
    ('read', 'quotes'),
    ('update', 'quotes'),
    ('delete', 'quotes'),
    ('create', 'services'),
    ('read', 'services'),
    ('update', 'services'),
    ('delete', 'services'),
    ('create', 'billing'),
    ('read', 'billing'),
    ('update', 'billing'),
    ('delete', 'billing'),
    ('create', 'inventory'),
    ('read', 'inventory'),
    ('update', 'inventory'),
    ('delete', 'inventory'),
    ('adjust', 'inventory'),
    ('create', 'labor_presets'),
    ('read', 'labor_presets'),
    ('update', 'labor_presets'),
    ('delete', 'labor_presets'),
    ('create', 'inspections'),
    ('read', 'inspections'),
    ('update', 'inspections'),
    ('delete', 'inspections'),
    ('create', 'tire_hotel'),
    ('read', 'tire_hotel'),
    ('update', 'tire_hotel'),
    ('delete', 'tire_hotel'),
    ('manage', 'tire_hotel'),
    ('read', 'reports'),
    ('create', 'reports'),
    ('update', 'reports'),
    ('delete', 'reports'),
    ('create', 'work_board'),
    ('read', 'work_board'),
    ('update', 'work_board'),
    ('delete', 'work_board'),
    ('read', 'ai_assistant'),
    ('read', 'settings'),
    ('update', 'settings'),
    ('create', 'invoices'),
    ('read', 'invoices'),
    ('update', 'invoices'),
    ('delete', 'invoices'),
    ('approve', 'invoices'),
    ('void', 'invoices'),
    ('create', 'suppliers'),
    ('read', 'suppliers'),
    ('update', 'suppliers'),
    ('delete', 'suppliers'),
    ('create', 'purchasing'),
    ('read', 'purchasing'),
    ('update', 'purchasing'),
    ('delete', 'purchasing'),
    ('approve', 'purchasing'),
    ('manage', 'purchasing'),
    ('read', 'timesheets'),
    ('update', 'timesheets')
) AS p(action, subject)
WHERE r."id" LIKE 'role\_full\_access\_%'
ON CONFLICT DO NOTHING;

UPDATE "organization_members" m
SET "roleId" = 'role_full_access_' || m."organizationId"
WHERE m."roleId" IS NULL
  AND m."role" NOT IN ('owner', 'admin')
  AND EXISTS (SELECT 1 FROM "roles" r WHERE r."id" = 'role_full_access_' || m."organizationId");

UPDATE "team_invitations" i
SET "roleId" = 'role_full_access_' || i."organizationId"
WHERE i."roleId" IS NULL
  AND i."status" = 'pending'
  AND i."role" NOT IN ('owner', 'admin')
  AND EXISTS (SELECT 1 FROM "roles" r WHERE r."id" = 'role_full_access_' || i."organizationId");
