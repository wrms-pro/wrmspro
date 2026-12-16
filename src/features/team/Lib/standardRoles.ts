import {
  type PermissionAction as PermissionActionType,
  PermissionAction,
  PermissionSubject,
  permissionGroups,
} from '@/lib/permissions'

export type ModuleMode = 'all' | 'write' | 'view' | 'none'

export interface StandardRolePreset {
  name: string
  permissions: { action: PermissionActionType; subject: string }[]
}

function actionsFor(subject: PermissionSubject, actions: PermissionActionType[]) {
  const group = permissionGroups.find((g) => g.subject === subject)
  if (!group) return []
  return group.permissions
    .filter((p) => actions.includes(p.action))
    .map((p) => ({ action: p.action, subject }))
}

export const STANDARD_ROLE_PRESETS: readonly StandardRolePreset[] = [
  {
    name: 'Bookkeeper',
    permissions: [
      ...actionsFor(PermissionSubject.DASHBOARD, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.BILLING, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
        PermissionAction.DELETE,
      ]),
      ...actionsFor(PermissionSubject.INVOICES, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
        PermissionAction.DELETE,
        PermissionAction.APPROVE,
        PermissionAction.VOID,
      ]),
      ...actionsFor(PermissionSubject.QUOTES, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.SERVICES, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.CUSTOMERS, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.SUPPLIERS, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.PURCHASING, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
        PermissionAction.APPROVE,
        PermissionAction.MANAGE,
      ]),
      ...actionsFor(PermissionSubject.REPORTS, [
        PermissionAction.READ,
        PermissionAction.CREATE,
        PermissionAction.UPDATE,
        PermissionAction.DELETE,
      ]),
      ...actionsFor(PermissionSubject.TIMESHEETS, [PermissionAction.READ]),
    ],
  },
  {
    name: 'Service advisor',
    permissions: [
      ...actionsFor(PermissionSubject.DASHBOARD, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.CUSTOMERS, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.VEHICLES, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.WORK_ORDERS, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.SERVICES, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.QUOTES, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.INSPECTIONS, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.BILLING, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.INVOICES, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.INVENTORY, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.LABOR_PRESETS, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.TIRE_HOTEL, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.WORK_BOARD, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.AI_ASSISTANT, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.TIMESHEETS, [PermissionAction.READ]),
    ],
  },
  {
    name: 'Technician',
    permissions: [
      ...actionsFor(PermissionSubject.DASHBOARD, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.VEHICLES, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.WORK_ORDERS, [
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.SERVICES, [PermissionAction.READ, PermissionAction.UPDATE]),
      ...actionsFor(PermissionSubject.INSPECTIONS, [
        PermissionAction.CREATE,
        PermissionAction.READ,
        PermissionAction.UPDATE,
      ]),
      ...actionsFor(PermissionSubject.INVENTORY, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.LABOR_PRESETS, [PermissionAction.READ]),
      ...actionsFor(PermissionSubject.TIRE_HOTEL, [PermissionAction.READ, PermissionAction.UPDATE]),
      ...actionsFor(PermissionSubject.WORK_BOARD, [PermissionAction.READ, PermissionAction.UPDATE]),
      ...actionsFor(PermissionSubject.TIMESHEETS, [PermissionAction.READ, PermissionAction.UPDATE]),
    ],
  },
] as const

export function permissionsForModuleMode(subject: string, mode: ModuleMode): string[] {
  const group = permissionGroups.find((g) => g.subject === subject)
  if (!group || mode === 'none') return []
  if (mode === 'all') return group.permissions.map((p) => `${p.action}:${group.subject}`)
  if (mode === 'view') {
    return group.permissions
      .filter((p) => p.action === PermissionAction.READ)
      .map((p) => `${p.action}:${group.subject}`)
  }
  return group.permissions
    .filter(
      (p) =>
        p.action === PermissionAction.READ ||
        p.action === PermissionAction.CREATE ||
        p.action === PermissionAction.UPDATE
    )
    .map((p) => `${p.action}:${group.subject}`)
}

export function detectModuleMode(subject: string, selected: Set<string>): ModuleMode | 'custom' {
  const group = permissionGroups.find((g) => g.subject === subject)
  if (!group) return 'none'
  const selectedInGroup = group.permissions.filter((p) => selected.has(`${p.action}:${subject}`))
  if (selectedInGroup.length === 0) return 'none'
  if (selectedInGroup.length === group.permissions.length) return 'all'
  if (selectedInGroup.length === 1 && selectedInGroup[0].action === PermissionAction.READ) {
    return 'view'
  }
  const writeKeys = new Set(permissionsForModuleMode(subject, 'write'))
  if (
    writeKeys.size > 0 &&
    selectedInGroup.length === writeKeys.size &&
    selectedInGroup.every((p) => writeKeys.has(`${p.action}:${subject}`))
  ) {
    return 'write'
  }
  return 'custom'
}
