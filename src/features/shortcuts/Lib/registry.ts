/**
 * WRMS Pro Keyboard Shortcut Registry
 * Central definition of all global and context-specific keyboard shortcuts.
 */

import type { Combo } from './keys'

export type ShortcutGroup = 'general' | 'create' | 'goTo' | 'calendar'

export type ShortcutDef = {
  id: string
  group: ShortcutGroup
  scope: 'global' | 'calendar'
  defaultKeys: Combo[]
  fixedKeys?: Combo[]
  sequence?: Combo
  label: string
  href?: string
  overLayers?: boolean
}

const goTo = (id: string, label: string, href: string, letter: string | null): ShortcutDef => ({
  id: `goTo.${id}`,
  group: 'goTo',
  scope: 'global',
  defaultKeys: [],
  sequence: letter ? `alt+g alt+${letter}` : undefined,
  label,
  href,
})

const calendarView = (view: string, letter: string, label: string): ShortcutDef => ({
  id: `calendar.${view}`,
  group: 'calendar',
  scope: 'calendar',
  defaultKeys: [letter],
  label,
})

export const SHORTCUTS: readonly ShortcutDef[] = [
  // General
  {
    id: 'general.search',
    group: 'general',
    scope: 'global',
    defaultKeys: ['mod+k'],
    fixedKeys: ['/'],
    label: 'Quick Search',
    overLayers: true,
  },
  {
    id: 'general.save',
    group: 'general',
    scope: 'global',
    defaultKeys: ['mod+s'],
    label: 'Save current form',
    overLayers: true,
  },
  {
    id: 'general.sidebar',
    group: 'general',
    scope: 'global',
    defaultKeys: ['mod+b'],
    label: 'Toggle sidebar',
    overLayers: true,
  },
  {
    id: 'general.help',
    group: 'general',
    scope: 'global',
    defaultKeys: ['?'],
    fixedKeys: ['mod+/'],
    label: 'Show shortcuts cheat sheet',
    overLayers: true,
  },

  // Create
  {
    id: 'create.workOrder',
    group: 'create',
    scope: 'global',
    defaultKeys: ['alt+w'],
    label: 'New Work Order',
    href: '/work-orders?new=1',
  },
  {
    id: 'create.quote',
    group: 'create',
    scope: 'global',
    defaultKeys: ['alt+q'],
    label: 'New Quote',
    href: '/quotes?create=true',
  },
  {
    id: 'create.customer',
    group: 'create',
    scope: 'global',
    defaultKeys: ['alt+c'],
    label: 'New Customer',
    href: '/customers?create=true',
  },
  {
    id: 'create.vehicle',
    group: 'create',
    scope: 'global',
    defaultKeys: ['alt+k'],
    label: 'New Vehicle',
    href: '/vehicles?create=true',
  },
  {
    id: 'create.part',
    group: 'create',
    scope: 'global',
    defaultKeys: ['alt+p'],
    label: 'New Inventory Part',
    href: '/inventory?create=true',
  },
  {
    id: 'create.appointment',
    group: 'create',
    scope: 'global',
    defaultKeys: ['alt+l'],
    label: 'New Appointment',
    href: '/calendar?new=1',
  },
  {
    id: 'create.inspection',
    group: 'create',
    scope: 'global',
    defaultKeys: ['alt+i'],
    label: 'New Inspection',
    href: '/inspections?create=true',
  },

  // Go to
  goTo('dashboard', 'Dashboard', '/dashboard', 'd'),
  goTo('workOrders', 'Work Orders', '/work-orders', 'w'),
  goTo('quotes', 'Quotes', '/quotes', 'q'),
  goTo('customers', 'Customers', '/customers', 'c'),
  goTo('vehicles', 'Vehicles', '/vehicles', 'k'),
  goTo('inventory', 'Inventory', '/inventory', 'p'),
  goTo('inspections', 'Inspections', '/inspections', 'i'),
  goTo('calendar', 'Calendar', '/calendar', 'l'),
  goTo('workBoard', 'Work Board', '/work-board', 'o'),
  goTo('messages', 'Messages', '/messages', 'm'),
  goTo('reminders', 'Reminders', '/reminders', 'r'),
  goTo('billing', 'Billing & Subscriptions', '/billing', 'b'),
  goTo('reports', 'Reports & Analytics', '/reports', null),
  goTo('timesheets', 'Technician Timesheets', '/timesheets', null),
  goTo('settings', 'Settings', '/settings', null),
  goTo('tireHotel', 'Tire Hotel', '/tire-hotel', null),
  goTo('laborPresets', 'Labor Presets', '/labor-presets', null),
  goTo('auditLog', 'Audit Log', '/audit-log', null),
  goTo('blog', 'Blog Manager', '/blog-admin', null),

  // Calendar
  calendarView('day', 'd', 'Day view'),
  calendarView('week', 'w', 'Week view'),
  calendarView('month', 'm', 'Month view'),
  {
    id: 'calendar.today',
    group: 'calendar',
    scope: 'calendar',
    defaultKeys: ['t'],
    label: 'Jump to today',
  },
]

export const SHORTCUT_GROUPS: readonly { id: ShortcutGroup; title: string; scope: string }[] = [
  { id: 'general', title: 'General & Global', scope: 'Anywhere in WRMS Pro' },
  { id: 'create', title: 'Create', scope: 'Anywhere in WRMS Pro' },
  { id: 'goTo', title: 'Go to (Alt+G then key)', scope: 'Anywhere in WRMS Pro' },
  { id: 'calendar', title: 'Calendar Views', scope: 'Only on Calendar page' },
]

const BY_ID = new Map(SHORTCUTS.map((def) => [def.id, def]))

export function shortcutById(id: string): ShortcutDef | undefined {
  return BY_ID.get(id)
}
