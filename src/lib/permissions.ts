export enum PermissionAction {
  CREATE = 'create',
  READ = 'read',
  UPDATE = 'update',
  DELETE = 'delete',
  MANAGE = 'manage',
  /** Approve a quote, purchase order, etc. */
  APPROVE = 'approve',
  /** Void a finalised invoice or purchase order. */
  VOID = 'void',
  /**
   * Change what is on the shelf: a stocktake correction, damage, a miscount.
   *
   * Separate from `UPDATE` because the two are different powers wearing one
   * name. Editing a part changes how it is described and priced; adjusting it
   * changes an asset, and writing off stock is the classic thing a workshop
   * wants to keep away from whoever tidies up part descriptions. `UPDATE
   * INVENTORY` gated both until this existed.
   */
  ADJUST = 'adjust',
}

export enum PermissionSubject {
  DASHBOARD = 'dashboard',
  VEHICLES = 'vehicles',
  CUSTOMERS = 'customers',
  WORK_ORDERS = 'work_orders',
  QUOTES = 'quotes',
  SERVICES = 'services',
  BILLING = 'billing',
  INVOICES = 'invoices',
  INVENTORY = 'inventory',
  LABOR_PRESETS = 'labor_presets',
  INSPECTIONS = 'inspections',
  TIRE_HOTEL = 'tire_hotel',
  REPORTS = 'reports',
  SETTINGS = 'settings',
  WORK_BOARD = 'work_board',
  AI_ASSISTANT = 'ai_assistant',
  /** Supplier management. */
  SUPPLIERS = 'suppliers',
  /** Purchase orders and goods receipt. */
  PURCHASING = 'purchasing',
}

export type PermissionInput = {
  action: PermissionAction
  subject: PermissionSubject
}

export type PermissionGroup = {
  name: string
  subject: PermissionSubject
  permissions: {
    action: PermissionAction
    label: string
  }[]
}

export const permissionGroups: PermissionGroup[] = [
  {
    name: 'Dashboard',
    subject: PermissionSubject.DASHBOARD,
    permissions: [{ action: PermissionAction.READ, label: 'View' }],
  },
  {
    name: 'Vehicles',
    subject: PermissionSubject.VEHICLES,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
    ],
  },
  {
    name: 'Customers',
    subject: PermissionSubject.CUSTOMERS,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
    ],
  },
  {
    name: 'Work Orders',
    subject: PermissionSubject.WORK_ORDERS,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
    ],
  },
  {
    name: 'Quotes',
    subject: PermissionSubject.QUOTES,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
    ],
  },
  {
    name: 'Services',
    subject: PermissionSubject.SERVICES,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
    ],
  },
  {
    name: 'Billing',
    subject: PermissionSubject.BILLING,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
    ],
  },
  {
    name: 'Inventory',
    subject: PermissionSubject.INVENTORY,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
      { action: PermissionAction.ADJUST, label: 'Adjust stock' },
    ],
  },
  {
    name: 'Labor Presets',
    subject: PermissionSubject.LABOR_PRESETS,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
    ],
  },
  {
    name: 'Inspections',
    subject: PermissionSubject.INSPECTIONS,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
    ],
  },
  {
    name: 'Tire Hotel',
    subject: PermissionSubject.TIRE_HOTEL,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
      { action: PermissionAction.MANAGE, label: 'Manage storage layout' },
    ],
  },
  {
    name: 'Reports',
    subject: PermissionSubject.REPORTS,
    permissions: [
      { action: PermissionAction.READ, label: 'View' },
      // Scheduled reports. The report-schedule actions have always required
      // these three, and the group offered only View -- so no role could hold
      // them and the checks were satisfiable only by owner, admin, an isAdmin
      // role, or the unassigned-member default. Adding them here takes nothing
      // away: no existing role holds them, so nobody loses access.
      { action: PermissionAction.CREATE, label: 'Schedule reports' },
      { action: PermissionAction.UPDATE, label: 'Edit report schedules' },
      { action: PermissionAction.DELETE, label: 'Delete report schedules' },
    ],
  },
  {
    name: 'Work Board',
    subject: PermissionSubject.WORK_BOARD,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
    ],
  },
  {
    name: 'AI Assistant',
    subject: PermissionSubject.AI_ASSISTANT,
    permissions: [{ action: PermissionAction.READ, label: 'View' }],
  },
  {
    name: 'Settings',
    subject: PermissionSubject.SETTINGS,
    permissions: [
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
    ],
  },
  {
    name: 'Invoices',
    subject: PermissionSubject.INVOICES,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
      { action: PermissionAction.APPROVE, label: 'Approve / finalise' },
      { action: PermissionAction.VOID, label: 'Void' },
    ],
  },
  {
    name: 'Suppliers',
    subject: PermissionSubject.SUPPLIERS,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create' },
      { action: PermissionAction.READ, label: 'View' },
      { action: PermissionAction.UPDATE, label: 'Edit' },
      { action: PermissionAction.DELETE, label: 'Delete' },
    ],
  },
  {
    name: 'Purchasing',
    subject: PermissionSubject.PURCHASING,
    permissions: [
      { action: PermissionAction.CREATE, label: 'Create purchase orders' },
      { action: PermissionAction.READ, label: 'View purchase orders' },
      { action: PermissionAction.UPDATE, label: 'Edit purchase orders' },
      { action: PermissionAction.DELETE, label: 'Delete purchase orders' },
      { action: PermissionAction.APPROVE, label: 'Send / approve POs' },
      { action: PermissionAction.MANAGE, label: 'Receive goods' },
    ],
  },
]

export function hasPermission(
  userPermissions: { action: string; subject: string }[],
  required: PermissionInput
): boolean {
  return userPermissions.some((p) => p.action === required.action && p.subject === required.subject)
}

export function hasAllPermissions(
  userPermissions: { action: string; subject: string }[],
  required: PermissionInput[]
): boolean {
  return required.every((req) => hasPermission(userPermissions, req))
}

// ---------------------------------------------------------------------------
// Authorization decision
//
// Extracted from withAuth so the rule can be read and tested on its own. It
// previously lived inline as a chain of negated booleans, where the branch
// that skipped every check was the easiest one to miss.
// ---------------------------------------------------------------------------

export type MembershipForAuthorization = {
  /** Built-in tier: "owner", "admin", "member". */
  role?: string | null
  /** Assigned custom role, or null when the member has none. */
  roleId?: string | null
  customRole?: {
    isAdmin: boolean
    permissions: { action: string; subject: string }[]
  } | null
}

/**
 * What a member with NO custom role assigned may do.
 *
 * "full" reproduces the behaviour this system has always had, and it is not a
 * safe default for a commercial product. Two things follow from it:
 *
 *  - An invitation may leave roleId null (the flow explicitly supports it), so
 *    an invited "member" lands with unrestricted access.
 *  - Role.onDelete is SetNull. Deleting a role therefore nulls roleId for every
 *    member who held it, silently promoting all of them here. Deleting a
 *    "Mechanic" role gave every mechanic full access, with nothing in the audit
 *    log saying so. deleteRole now refuses while members are still assigned,
 *    which closes that path, but this default is why it was open.
 *
 * Changing this to "none" is a one-line edit and is the intended end state. It
 * is deliberately NOT done here: every existing member without a role would
 * lose access the moment it deployed. It needs a migration that first assigns
 * everyone an explicit role, and a product decision about what each role grants.
 */
export const UNASSIGNED_MEMBER_ACCESS: 'full' | 'none' = 'full'

export type AuthorizationResult = {
  allowed: boolean
  /** Why, for audit and for tests. Never shown to the user. */
  reason:
    | 'super_admin'
    | 'owner_or_admin'
    | 'admin_role'
    | 'unassigned_member_default'
    | 'granted_by_role'
    | 'denied_by_role'
    | 'denied_no_access'
}

/**
 * Decide whether a member may perform an action.
 *
 * Order matters: the unrestricted tiers short-circuit first, then the explicit
 * role grant, and only then the default for a member with no role at all.
 */
export function resolveAuthorization(
  membership: MembershipForAuthorization | null | undefined,
  required: PermissionInput[],
  options: { isSuperAdmin?: boolean } = {}
): AuthorizationResult {
  if (options.isSuperAdmin) return { allowed: true, reason: 'super_admin' }

  if (membership?.role === 'owner' || membership?.role === 'admin') {
    return { allowed: true, reason: 'owner_or_admin' }
  }

  if (membership?.customRole?.isAdmin === true) {
    return { allowed: true, reason: 'admin_role' }
  }

  if (!membership?.roleId) {
    return UNASSIGNED_MEMBER_ACCESS === 'full'
      ? { allowed: true, reason: 'unassigned_member_default' }
      : { allowed: false, reason: 'denied_no_access' }
  }

  const granted = membership.customRole?.permissions ?? []
  return hasAllPermissions(granted, required)
    ? { allowed: true, reason: 'granted_by_role' }
    : { allowed: false, reason: 'denied_by_role' }
}

/**
 * Whether a member may change the workshop's plan or open the payment portal.
 *
 * Owners and admins may; so may a custom role marked admin, and -- per
 * UNASSIGNED_MEMBER_ACCESS -- a member with no custom role at all. A member
 * whose custom role does not grant settings changes may not. The four billing
 * API routes checked membership alone, so anyone in the workshop could
 * upgrade, downgrade, cancel or change the card on file.
 */
export function canManageBilling(membership: MembershipForAuthorization): boolean {
  if (membership.role === 'owner' || membership.role === 'admin') return true
  if (membership.customRole?.isAdmin) return true
  if (!membership.roleId) return UNASSIGNED_MEMBER_ACCESS === 'full'
  return hasPermission(membership.customRole?.permissions ?? [], {
    action: PermissionAction.UPDATE,
    subject: PermissionSubject.SETTINGS,
  })
}
