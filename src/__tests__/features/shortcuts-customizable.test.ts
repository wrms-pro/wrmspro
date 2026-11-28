import { describe, it, expect } from 'vitest'
import {
  DEFAULT_SHORTCUT_PREFS,
  activeKeys,
  assignKey,
  assignedKeys,
  comboProblem,
  findClash,
  isChanged,
  isSwitchedOff,
  matchShortcut,
  normalizeShortcutPrefs,
  resetKey,
  setSwitchedOff,
  startsSequence,
  type ShortcutPrefs,
} from '@/features/shortcuts/Lib/preferences'
import { shortcutById } from '@/features/shortcuts/Lib/registry'
import { comboText, parseCombo } from '@/features/shortcuts/Lib/keys'

describe('Customizable Keyboard Shortcuts (Phase 1)', () => {
  const searchDef = shortcutById('general.search')!
  const saveDef = shortcutById('general.save')!
  const workOrderDef = shortcutById('create.workOrder')!
  const calendarWeekDef = shortcutById('calendar.week')!
  const goToWorkOrdersDef = shortcutById('goTo.workOrders')!

  it('provides default preferences with master, single-key, and sequence toggles enabled', () => {
    expect(DEFAULT_SHORTCUT_PREFS.enabled).toBe(true)
    expect(DEFAULT_SHORTCUT_PREFS.singleKeys).toBe(true)
    expect(DEFAULT_SHORTCUT_PREFS.goToSequences).toBe(true)
    expect(DEFAULT_SHORTCUT_PREFS.overrides).toEqual({})
    expect(DEFAULT_SHORTCUT_PREFS.disabled).toEqual([])
  })

  it('parses valid combos and rejects reserved or invalid combinations', () => {
    expect(parseCombo('mod+k')).not.toBeNull()
    expect(parseCombo('alt+w')).not.toBeNull()
    expect(parseCombo('alt+g')).not.toBeNull()

    // Reserved combinations (Ctrl+N, Ctrl+T, Ctrl+W)
    expect(comboProblem(searchDef, 'mod+t')).toBe('reserved')
    expect(comboProblem(searchDef, 'mod+w')).toBe('reserved')

    // Needs modifier for global scope
    expect(comboProblem(searchDef, 'x')).toBe('needsModifier')

    // Valid global modifier combo
    expect(comboProblem(searchDef, 'alt+m')).toBeNull()
  })

  it('assigns custom keys and detects clashes', () => {
    let prefs: ShortcutPrefs = { ...DEFAULT_SHORTCUT_PREFS }

    // Assigning new key to general.save
    prefs = assignKey(saveDef, 'mod+shift+s', prefs)
    expect(isChanged(saveDef, prefs)).toBe(true)
    expect(assignedKeys(saveDef, prefs)).toEqual(['mod+shift+s'])

    // Resetting returns back to default
    prefs = resetKey(saveDef, prefs)
    expect(isChanged(saveDef, prefs)).toBe(false)
    expect(assignedKeys(saveDef, prefs)).toEqual(['mod+s'])

    // Clash detection: alt+w is default for create.workOrder
    const clash = findClash(saveDef, 'alt+w', prefs)
    expect(clash?.id).toBe('create.workOrder')
  })

  it('supports switching off individual shortcuts', () => {
    let prefs: ShortcutPrefs = { ...DEFAULT_SHORTCUT_PREFS }
    expect(isSwitchedOff(workOrderDef, prefs)).toBe(false)

    prefs = setSwitchedOff(workOrderDef, true, prefs)
    expect(isSwitchedOff(workOrderDef, prefs)).toBe(true)
    expect(activeKeys(workOrderDef, prefs)).toEqual([])

    prefs = setSwitchedOff(workOrderDef, false, prefs)
    expect(isSwitchedOff(workOrderDef, prefs)).toBe(false)
    expect(activeKeys(workOrderDef, prefs)).toContain('alt+w')
  })

  it('respects single-letter calendar key toggle', () => {
    const enabledPrefs = { ...DEFAULT_SHORTCUT_PREFS, singleKeys: true }
    const disabledPrefs = { ...DEFAULT_SHORTCUT_PREFS, singleKeys: false }

    expect(activeKeys(calendarWeekDef, enabledPrefs)).toContain('w')
    expect(activeKeys(calendarWeekDef, disabledPrefs)).not.toContain('w')
  })

  it('recognizes Alt+G sequence starter and matches sequence combo', () => {
    const prefs = { ...DEFAULT_SHORTCUT_PREFS }
    const ctx = {
      prefs,
      typing: false,
      layerOpen: false,
      available: () => true,
    }

    expect(startsSequence('alt+g', ctx)).toBe(true)
    expect(startsSequence('alt+x', ctx)).toBe(false)

    const matched = matchShortcut(['alt+g alt+w'], ctx)
    expect(matched?.id).toBe('goTo.workOrders')
  })

  it('disables all shortcut execution when master switch is off', () => {
    const offPrefs: ShortcutPrefs = { ...DEFAULT_SHORTCUT_PREFS, enabled: false }
    const ctx = {
      prefs: offPrefs,
      typing: false,
      layerOpen: false,
      available: () => true,
    }

    expect(matchShortcut(['mod+s'], ctx)).toBeNull()
    expect(matchShortcut(['alt+w'], ctx)).toBeNull()
    expect(startsSequence('alt+g', ctx)).toBe(false)
  })

  it('normalizes corrupted or malicious localStorage inputs safely', () => {
    const malicious = {
      enabled: 'truthy',
      singleKeys: false,
      goToSequences: true,
      overrides: {
        'general.save': 'mod+t', // Reserved - should be omitted
        'invalid.id': 'mod+x', // Non-existent - should be omitted
        'general.search': 'mod+shift+f', // Valid
      },
      disabled: ['invalid.id', 'general.sidebar'],
    }

    const normalized = normalizeShortcutPrefs(malicious)
    expect(normalized.enabled).toBe(true)
    expect(normalized.singleKeys).toBe(false)
    expect(normalized.overrides['general.save']).toBeUndefined()
    expect(normalized.overrides['invalid.id']).toBeUndefined()
    expect(normalized.overrides['general.search']).toBe('mod+shift+f')
    expect(normalized.disabled).toEqual(['general.sidebar'])
  })

  it('formats combo texts cleanly across platforms', () => {
    expect(comboText('mod+s', 'mac')).toBe('⌘ S')
    expect(comboText('mod+s', 'other')).toBe('Ctrl+S')
    expect(comboText('alt+g alt+w', 'other', ' then ')).toBe('Alt+G then Alt+W')
  })
})
