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
  /**
   * The Timesheets page: everyone's clocked time, and correcting it.
   *
   * Separate from SERVICES on purpose. A mechanic clocking on to their own job
   * is a change to that job and stays gated on UPDATE SERVICES, exactly as it
   * was. Reading every technician's hours, and rewriting them, is a payroll
   * power -- and holding it must not quietly grant general work-order edits,
   * nor the other way round.
   */
  TIMESHEETS = 'timesheets',
  /** Workshop blog and marketing content management. */
  BLOG = 'blog',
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
  {
    name: 'Timesheets',
    subject: PermissionSubject.TIMESHEETS,
    permissions: [
      { action: PermissionAction.READ, label: 'View' },
      // Add, correct, stop and delete entries. Viewing includes the CSV
      // export: it is the same data the page already shows.
      { action: PermissionAction.UPDATE, label: 'Edit' },
    ],
  },
  {
    name: 'Blog',
    subject: PermissionSubject.BLOG,
    permissions: [
      { action: PermissionAction.READ, label: 'View blog articles (blog.view)' },
      { action: PermissionAction.CREATE, label: 'Create blog articles (blog.create)' },
      { action: PermissionAction.UPDATE, label: 'Write & edit articles (blog.write)' },
      { action: PermissionAction.DELETE, label: 'Delete blog articles (blog.delete)' },
      { action: PermissionAction.APPROVE, label: 'Publish articles (blog.publish)' },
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
 * It is now "none": a member with no role may do nothing until an owner or
 * admin assigns one. The migration 20260926090000_explicit_role_for_roleless_members
 * ran first and gave every existing role-less member (and every pending
 * invitation without a role) an explicit "Full access (migrated)" role, so the
 * switch took nobody's access away -- it only made what they had visible and
 * narrowable.
 */
export const UNASSIGNED_MEMBER_ACCESS: 'full' | 'none' = 'none'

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

/**
 * Checks whether a staff member holds a dedicated "Blogger" role.
 * A Blogger has blog permissions but is strictly isolated from core workshop data
 * (work orders, customers, vehicles, financial billing, inventory).
 */
export function isBloggerRole(membership: MembershipForAuthorization | null | undefined): boolean {
  if (!membership || !membership.roleId) return false
  if (membership.role === 'owner' || membership.role === 'admin') return false
  if (membership.customRole?.isAdmin) return false

  const permissions = membership.customRole?.permissions ?? []
  const hasBlog = permissions.some((p) => p.subject === PermissionSubject.BLOG)
  const hasCoreWorkshopAccess = permissions.some(
    (p) =>
      p.subject === PermissionSubject.WORK_ORDERS ||
      p.subject === PermissionSubject.INVOICES ||
      p.subject === PermissionSubject.BILLING ||
      p.subject === PermissionSubject.CUSTOMERS ||
      p.subject === PermissionSubject.VEHICLES ||
      p.subject === PermissionSubject.INVENTORY ||
      p.subject === PermissionSubject.SETTINGS
  )

  return hasBlog && !hasCoreWorkshopAccess
}
