/**
 * WRMS Pro Keyboard Shortcut Preferences & State Management
 */

import { type Combo, hasModifier, isCharacterKey, isReservedCombo, parseCombo } from './keys'
import { SHORTCUTS, type ShortcutDef, shortcutById } from './registry'

export const SHORTCUTS_STORAGE_KEY = 'wrmspro-keyboard-shortcuts'
export const SHORTCUTS_CHANGED_EVENT = 'wrmspro:shortcuts-changed'

export type ShortcutPrefs = {
  /** Off: no shortcuts in the registry execute. */
  enabled: boolean
  /** Off: bare character keys (the calendar's letters like W, M, D) do nothing. */
  singleKeys: boolean
  /** On: Alt+G, then Alt and a page's letter, opens that page. */
  goToSequences: boolean
  /** Shortcut id to the one key that replaces its defaults; '' is no key. */
  overrides: Record<string, Combo>
  /** Shortcut ids switched off. */
  disabled: string[]
}

export const DEFAULT_SHORTCUT_PREFS: ShortcutPrefs = {
  enabled: true,
  singleKeys: true,
  goToSequences: true,
  overrides: {},
  disabled: [],
}

export type ComboProblem = 'invalid' | 'reserved' | 'taken' | 'needsModifier'

function isHeldForGood(def: ShortcutDef, combo: Combo): boolean {
  return SHORTCUTS.some(
    (other) =>
      other.sequence?.startsWith(`${combo} `) ||
      (other.id !== def.id && other.fixedKeys?.includes(combo))
  )
}

export function comboProblem(def: ShortcutDef, combo: Combo): ComboProblem | null {
  if (!parseCombo(combo)) return 'invalid'
  if (isReservedCombo(combo)) return 'reserved'
  if (isHeldForGood(def, combo)) return 'taken'
  if (def.scope === 'global' && !hasModifier(combo)) return 'needsModifier'
  return null
}

export function normalizeShortcutPrefs(input: unknown): ShortcutPrefs {
  if (!input || typeof input !== 'object') return DEFAULT_SHORTCUT_PREFS
  const raw = input as Record<string, unknown>
  const overrides: Record<string, Combo> = {}

  if (raw.overrides && typeof raw.overrides === 'object') {
    for (const [id, combo] of Object.entries(raw.overrides as Record<string, unknown>)) {
      const def = shortcutById(id)
      if (!def || typeof combo !== 'string') continue
      if (combo === '') {
        if (def.defaultKeys.length > 0) overrides[id] = ''
        continue
      }
      if (comboProblem(def, combo)) continue
      if (def.defaultKeys.length === 1 && def.defaultKeys[0] === combo) continue
      overrides[id] = combo
    }
  }

  const disabled = Array.isArray(raw.disabled)
    ? [...new Set(raw.disabled.filter((id): id is string => typeof id === 'string'))].filter(
        (id) => !!shortcutById(id)
      )
    : []

  return {
    enabled: raw.enabled !== false,
    singleKeys: raw.singleKeys !== false,
    goToSequences: raw.goToSequences !== false,
    overrides,
    disabled,
  }
}

export function loadShortcutPrefs(): ShortcutPrefs {
  if (typeof window === 'undefined') return DEFAULT_SHORTCUT_PREFS
  try {
    const raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY)
    if (!raw) return DEFAULT_SHORTCUT_PREFS
    return normalizeShortcutPrefs(JSON.parse(raw))
  } catch {
    return DEFAULT_SHORTCUT_PREFS
  }
}

export function saveShortcutPrefs(prefs: ShortcutPrefs): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(prefs))
    window.dispatchEvent(new CustomEvent(SHORTCUTS_CHANGED_EVENT, { detail: prefs }))
  } catch {
    // LocalStorage quota or blocked
  }
}

function isChosenElsewhere(def: ShortcutDef, combo: Combo, prefs: ShortcutPrefs): boolean {
  return Object.entries(prefs.overrides).some(([id, key]) => id !== def.id && key === combo)
}

export function assignedKeys(def: ShortcutDef, prefs: ShortcutPrefs): Combo[] {
  const override = prefs.overrides[def.id]
  if (override === undefined) {
    return def.defaultKeys.filter((combo) => !isChosenElsewhere(def, combo, prefs))
  }
  return override ? [override] : []
}

export function activeKeys(def: ShortcutDef, prefs: ShortcutPrefs): Combo[] {
  if (!prefs.enabled || isSwitchedOff(def, prefs)) return []
  const keys = [...assignedKeys(def, prefs), ...(def.fixedKeys ?? [])]
  if (def.sequence && prefs.goToSequences) keys.push(def.sequence)
  return prefs.singleKeys ? keys : keys.filter((combo) => !isCharacterKey(combo))
}

export function isSwitchedOff(def: ShortcutDef, prefs: ShortcutPrefs): boolean {
  return prefs.disabled.includes(def.id)
}

export function setSwitchedOff(
  def: ShortcutDef,
  off: boolean,
  prefs: ShortcutPrefs
): ShortcutPrefs {
  const disabled = prefs.disabled.filter((id) => id !== def.id)
  if (off) disabled.push(def.id)
  return { ...prefs, disabled }
}

export function isChanged(def: ShortcutDef, prefs: ShortcutPrefs): boolean {
  return prefs.overrides[def.id] !== undefined
}

export function assignKey(def: ShortcutDef, combo: Combo, prefs: ShortcutPrefs): ShortcutPrefs {
  const overrides = { ...prefs.overrides }
  for (const other of SHORTCUTS) {
    if (other.id === def.id) continue
    const keys = assignedKeys(other, prefs)
    if (!keys.includes(combo)) continue
    const rest = keys.filter((key) => key !== combo)
    overrides[other.id] = rest[0] ?? ''
  }
  overrides[def.id] = combo
  return normalizeShortcutPrefs({ ...prefs, overrides })
}

export function resetKey(def: ShortcutDef, prefs: ShortcutPrefs): ShortcutPrefs {
  const overrides = { ...prefs.overrides }
  delete overrides[def.id]
  return { ...prefs, overrides }
}

export function findClash(
  def: ShortcutDef,
  combo: Combo,
  prefs: ShortcutPrefs,
  consider: (other: ShortcutDef) => boolean = () => true
): ShortcutDef | null {
  for (const other of SHORTCUTS) {
    if (other.id === def.id || !consider(other)) continue
    const held = [...assignedKeys(other, prefs), ...(other.fixedKeys ?? [])]
    if (held.includes(combo)) return other
  }
  return null
}

export type MatchContext = {
  prefs: ShortcutPrefs
  typing: boolean
  layerOpen: boolean
  available: (def: ShortcutDef) => boolean
}

export function startsSequence(combo: Combo, ctx: MatchContext): boolean {
  if (!ctx.prefs.enabled || ctx.layerOpen) return false
  if (ctx.typing && !hasModifier(combo)) return false
  return SHORTCUTS.some(
    (def) =>
      ctx.available(def) && activeKeys(def, ctx.prefs).some((key) => key.startsWith(`${combo} `))
  )
}

export function matchShortcut(combos: readonly Combo[], ctx: MatchContext): ShortcutDef | null {
  if (!ctx.prefs.enabled) return null
  for (const combo of combos) {
    if (ctx.typing && !hasModifier(combo)) continue
    for (const def of SHORTCUTS) {
      if (ctx.layerOpen && !def.overLayers) continue
      if (!activeKeys(def, ctx.prefs).includes(combo)) continue
      if (!ctx.available(def)) continue
      return def
    }
  }
  return null
}
