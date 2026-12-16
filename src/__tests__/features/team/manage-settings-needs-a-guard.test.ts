/**
 * Every action gated on `manage settings` must also check the caller's role.
 *
 * `MANAGE SETTINGS` is required by seven files in this directory and is
 * grantable by nobody: `PERMISSION_GROUPS` offers the Settings subject only
 * View and Edit, so no custom role can hold it. That leaves four ways past the
 * check, and three of them are what you would expect -- super admin, owner or
 * admin by role, an isAdmin custom role.
 *
 * The fourth is `UNASSIGNED_MEMBER_ACCESS`, which passes any member who has not
 * been given a custom role. That is the *default* state of a new member, so in
 * practice `requiredPermissions: [MANAGE SETTINGS]` admits ordinary staff while
 * looking like it admits only administrators. `sendInvitation` relied on it
 * alone and could be called by a mechanic with `role: "admin"`.
 *
 * The rule this fixes in place: if an action requires `manage settings`, it
 * must also refuse members explicitly. This is a source-level check because the
 * property is "the guard exists at all", and the way it gets lost is a new
 * action written by copying one that has the permission line but forgetting the
 * one below it.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ACTIONS_DIR = join(process.cwd(), 'src/features/team/Actions')

const REQUIRES_MANAGE_SETTINGS =
  /PermissionAction\.MANAGE,\s*subject:\s*PermissionSubject\.SETTINGS/

/**
 * Any of the explicit role checks used in this directory. They are worded
 * differently per action, so this matches the shape rather than the sentence.
 */
const HAS_ROLE_GUARD = [
  /role\s*!==\s*["']owner["']/,
  /role\s*===\s*["']member["']/,
  /!isAdmin/,
  /isSuperAdmin/,
]

const files = readdirSync(ACTIONS_DIR)
  .filter((f) => f.endsWith('.ts'))
  .map((name) => ({ name, source: readFileSync(join(ACTIONS_DIR, name), 'utf8') }))

describe('actions gated on manage settings', () => {
  const gated = files.filter((f) => REQUIRES_MANAGE_SETTINGS.test(f.source))

  it('found them', () => {
    // Vacuity guard: a renamed enum would otherwise empty this silently.
    expect(gated.map((f) => f.name).sort()).toEqual([
      'assignRole.ts',
      'boardOnlyTechnician.ts',
      'cancelInvitation.ts',
      'createRole.ts',
      'createStandardRoles.ts',
      'deleteRole.ts',
      'resendInvitation.ts',
      'sendInvitation.ts',
      'teamActions.ts',
      'updateRole.ts',
    ])
  })

  it.each(
    gated.map((f) => [f.name, f.source])
  )('%s also checks the caller’s role', (name, source) => {
    const guarded = HAS_ROLE_GUARD.some((pattern) => pattern.test(source))
    expect(
      guarded,
      `${name} is gated only on "manage settings", which no custom role can hold ` +
        'and which the unassigned-member default passes. Add an explicit ' +
        'owner/admin check, as every sibling action does.'
    ).toBe(true)
  })
})

describe('manage settings is genuinely ungrantable', () => {
  it('is not offered by the role editor', async () => {
    // If this ever changes, the reasoning above needs revisiting: the
    // permission would then mean something on its own.
    const { permissionGroups, PermissionAction, PermissionSubject } = await import(
      '@/lib/permissions'
    )
    const settings = permissionGroups.find((g) => g.subject === PermissionSubject.SETTINGS)

    expect(settings, 'Settings group disappeared from permissionGroups').toBeDefined()
    expect(settings?.permissions.map((p) => p.action)).not.toContain(PermissionAction.MANAGE)
  })
})
