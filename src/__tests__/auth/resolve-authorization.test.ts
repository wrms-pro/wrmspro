import { readFileSync } from 'node:fs'
/**
 * The authorization decision, on its own.
 *
 * It used to live inline in withAuth as a chain of negated booleans:
 *
 *   const hasNoCustomRole = !membership?.roleId
 *   if (!isOwnerOrAdmin && !roleIsAdmin && !hasNoCustomRole) { ...check... }
 *
 * A member with no custom role fell straight past every check. That is a
 * supported state -- an invitation may carry a null roleId -- so it was not a
 * corner case, and it combined badly with Role.onDelete: SetNull.
 */
import { describe, expect, it } from 'vitest'
import {
  PermissionAction,
  PermissionSubject,
  resolveAuthorization,
  UNASSIGNED_MEMBER_ACCESS,
} from '@/lib/permissions'

const NEEDS_INVOICE_WRITE = [
  { action: PermissionAction.UPDATE, subject: PermissionSubject.BILLING },
]

const mechanic = {
  role: 'member',
  roleId: 'role-mechanic',
  customRole: {
    isAdmin: false,
    permissions: [
      { action: PermissionAction.READ, subject: PermissionSubject.WORK_ORDERS },
      { action: PermissionAction.UPDATE, subject: PermissionSubject.WORK_ORDERS },
    ],
  },
}

describe('resolveAuthorization', () => {
  it('lets a super admin through', () => {
    expect(resolveAuthorization(null, NEEDS_INVOICE_WRITE, { isSuperAdmin: true })).toEqual({
      allowed: true,
      reason: 'super_admin',
    })
  })

  it('lets owners and admins through', () => {
    for (const role of ['owner', 'admin']) {
      expect(resolveAuthorization({ role, roleId: null }, NEEDS_INVOICE_WRITE)).toMatchObject({
        allowed: true,
        reason: 'owner_or_admin',
      })
    }
  })

  it('lets an admin-flagged custom role through', () => {
    const result = resolveAuthorization(
      { role: 'member', roleId: 'r1', customRole: { isAdmin: true, permissions: [] } },
      NEEDS_INVOICE_WRITE
    )
    expect(result).toMatchObject({ allowed: true, reason: 'admin_role' })
  })

  it('grants what a role actually holds', () => {
    const result = resolveAuthorization(mechanic, [
      { action: PermissionAction.UPDATE, subject: PermissionSubject.WORK_ORDERS },
    ])
    expect(result).toMatchObject({ allowed: true, reason: 'granted_by_role' })
  })

  it('denies what a role does not hold', () => {
    // The case that matters: a mechanic must not be able to edit billing.
    const result = resolveAuthorization(mechanic, NEEDS_INVOICE_WRITE)
    expect(result).toMatchObject({ allowed: false, reason: 'denied_by_role' })
  })

  it('requires every listed permission, not just one', () => {
    const result = resolveAuthorization(mechanic, [
      { action: PermissionAction.READ, subject: PermissionSubject.WORK_ORDERS },
      { action: PermissionAction.DELETE, subject: PermissionSubject.WORK_ORDERS },
    ])
    expect(result.allowed).toBe(false)
  })

  it('does not treat MANAGE as implying the other actions', () => {
    // hasPermission is an exact match, so a role holding MANAGE:tire_hotel does
    // not thereby hold READ:tire_hotel. Worth pinning: it is a trap for whoever
    // configures roles next.
    const manager = {
      role: 'member',
      roleId: 'r1',
      customRole: {
        isAdmin: false,
        permissions: [{ action: PermissionAction.MANAGE, subject: PermissionSubject.TIRE_HOTEL }],
      },
    }
    const result = resolveAuthorization(manager, [
      { action: PermissionAction.READ, subject: PermissionSubject.TIRE_HOTEL },
    ])
    expect(result.allowed).toBe(false)
  })

  it('does not leak permissions across subjects', () => {
    const result = resolveAuthorization(mechanic, [
      { action: PermissionAction.UPDATE, subject: PermissionSubject.INVENTORY },
    ])
    expect(result.allowed).toBe(false)
  })

  describe('a member with no custom role', () => {
    // This is the fail-open. The behaviour is preserved on purpose -- flipping
    // it would remove access from every existing member without a role the
    // moment it deployed -- but it is now one named constant rather than a
    // hidden branch, and these tests say exactly what it does.
    const unassigned = { role: 'member', roleId: null, customRole: null }

    it('follows the documented default rather than skipping the check', () => {
      const result = resolveAuthorization(unassigned, NEEDS_INVOICE_WRITE)
      expect(result.reason).toBe(
        UNASSIGNED_MEMBER_ACCESS === 'full' ? 'unassigned_member_default' : 'denied_no_access'
      )
      expect(result.allowed).toBe(UNASSIGNED_MEMBER_ACCESS === 'full')
    })

    it('now grants nothing, and only because a migration assigned roles first', () => {
      // The flip was deliberate: UNASSIGNED_MEMBER_ACCESS became 'none' in the
      // same change as the migration that gave every role-less member (and
      // pending invitation) an explicit role holding what they had before. If
      // this constant ever moves again, it must move with a migration too.
      expect(UNASSIGNED_MEMBER_ACCESS).toBe('none')
      expect(resolveAuthorization(unassigned, NEEDS_INVOICE_WRITE).allowed).toBe(false)
      const migration = readFileSync(
        'prisma/migrations/20260926090000_explicit_role_for_roleless_members/migration.sql',
        'utf8'
      )
      expect(migration).toContain('UPDATE "organization_members"')
      expect(migration).toContain('UPDATE "team_invitations"')
      // Not an admin role: role-less members never passed the owner/admin
      // checks, and the migration must not start letting them.
      expect(migration).toMatch(/'Full access \(migrated\)', false/)
    })
  })

  it('denies a member with no membership at all', () => {
    expect(resolveAuthorization(undefined, NEEDS_INVOICE_WRITE).allowed).toBe(
      UNASSIGNED_MEMBER_ACCESS === 'full'
    )
  })
})
