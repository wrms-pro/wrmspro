import { describe, expect, it } from 'vitest'
import {
  STANDARD_ROLE_PRESETS,
  detectModuleMode,
  permissionsForModuleMode,
} from '@/features/team/Lib/standardRoles'
import {
  PermissionAction,
  PermissionSubject,
  UNASSIGNED_MEMBER_ACCESS,
  permissionGroups,
  resolveAuthorization,
} from '@/lib/permissions'

describe('Phase 2 Custom Roles Matrix & Standard Presets', () => {
  it('renders all 20 required module subjects in permissionGroups', () => {
    const subjects = permissionGroups.map((g) => g.subject)
    expect(subjects).toEqual(
      expect.arrayContaining([
        PermissionSubject.DASHBOARD,
        PermissionSubject.VEHICLES,
        PermissionSubject.CUSTOMERS,
        PermissionSubject.WORK_ORDERS,
        PermissionSubject.QUOTES,
        PermissionSubject.SERVICES,
        PermissionSubject.BILLING,
        PermissionSubject.INVOICES,
        PermissionSubject.INVENTORY,
        PermissionSubject.LABOR_PRESETS,
        PermissionSubject.INSPECTIONS,
        PermissionSubject.TIRE_HOTEL,
        PermissionSubject.REPORTS,
        PermissionSubject.TIMESHEETS,
        PermissionSubject.WORK_BOARD,
        PermissionSubject.AI_ASSISTANT,
        PermissionSubject.SETTINGS,
        PermissionSubject.SUPPLIERS,
        PermissionSubject.PURCHASING,
        PermissionSubject.BLOG,
      ])
    )
    expect(permissionGroups).toHaveLength(20)
  })

  it('maps per-module mode switches (All / View / Write / None) accurately', () => {
    const allInvoices = new Set(permissionsForModuleMode(PermissionSubject.INVOICES, 'all'))
    expect(detectModuleMode(PermissionSubject.INVOICES, allInvoices)).toBe('all')
    expect(allInvoices.size).toBe(6)

    const viewInvoices = new Set(permissionsForModuleMode(PermissionSubject.INVOICES, 'view'))
    expect(detectModuleMode(PermissionSubject.INVOICES, viewInvoices)).toBe('view')
    expect(Array.from(viewInvoices)).toEqual([
      `${PermissionAction.READ}:${PermissionSubject.INVOICES}`,
    ])

    const writeInvoices = new Set(permissionsForModuleMode(PermissionSubject.INVOICES, 'write'))
    expect(detectModuleMode(PermissionSubject.INVOICES, writeInvoices)).toBe('write')
    expect(writeInvoices.has(`${PermissionAction.VOID}:${PermissionSubject.INVOICES}`)).toBe(false)
    expect(writeInvoices.has(`${PermissionAction.UPDATE}:${PermissionSubject.INVOICES}`)).toBe(true)

    const noneInvoices = new Set(permissionsForModuleMode(PermissionSubject.INVOICES, 'none'))
    expect(detectModuleMode(PermissionSubject.INVOICES, noneInvoices)).toBe('none')
    expect(noneInvoices.size).toBe(0)
  })

  it('refuses unassigned role-less members on every screen (UNASSIGNED_MEMBER_ACCESS=none)', () => {
    expect(UNASSIGNED_MEMBER_ACCESS).toBe('none')

    const unassigned = { role: 'member', roleId: null, customRole: null }
    expect(
      resolveAuthorization(unassigned, [
        { action: PermissionAction.READ, subject: PermissionSubject.DASHBOARD },
      ])
    ).toEqual({ allowed: false, reason: 'denied_no_access' })

    expect(
      resolveAuthorization(unassigned, [
        { action: PermissionAction.READ, subject: PermissionSubject.WORK_ORDERS },
      ])
    ).toEqual({ allowed: false, reason: 'denied_no_access' })
  })

  it('enforces Technician vs Bookkeeper vs Service advisor standard role boundaries', () => {
    const technician = STANDARD_ROLE_PRESETS.find((r) => r.name === 'Technician')
    const bookkeeper = STANDARD_ROLE_PRESETS.find((r) => r.name === 'Bookkeeper')
    const advisor = STANDARD_ROLE_PRESETS.find((r) => r.name === 'Service advisor')

    expect(technician).toBeDefined()
    expect(bookkeeper).toBeDefined()
    expect(advisor).toBeDefined()

    const techMembership = {
      role: 'member',
      roleId: 'role_tech',
      customRole: { isAdmin: false, permissions: technician!.permissions.map((p) => ({ ...p })) },
    }

    // Allowed for Technician
    expect(
      resolveAuthorization(techMembership, [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.WORK_ORDERS },
      ]).allowed
    ).toBe(true)
    expect(
      resolveAuthorization(techMembership, [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ]).allowed
    ).toBe(true)

    // Blocked for Technician (Billing, Invoices, Settings)
    expect(
      resolveAuthorization(techMembership, [
        { action: PermissionAction.READ, subject: PermissionSubject.BILLING },
      ]).allowed
    ).toBe(false)
    expect(
      resolveAuthorization(techMembership, [
        { action: PermissionAction.READ, subject: PermissionSubject.INVOICES },
      ]).allowed
    ).toBe(false)
    expect(
      resolveAuthorization(techMembership, [
        { action: PermissionAction.CREATE, subject: PermissionSubject.INVOICES },
      ]).allowed
    ).toBe(false)
    expect(
      resolveAuthorization(techMembership, [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ]).allowed
    ).toBe(false)
  })
})
