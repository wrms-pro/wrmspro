/**
 * WRMS Pro Keyboard Shortcut Combo & Key Handling Utilities
 */

export type Combo = string
export type Platform = 'mac' | 'other'

export type KeyEventLike = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
> & { getModifierState?: (key: string) => boolean }

const IGNORED_KEYS = new Set([
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'AltGraph',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Dead',
  'Process',
  'Unidentified',
  'OS',
  'Fn',
  'ContextMenu',
])

export function detectPlatform(): Platform {
  if (typeof navigator === 'undefined') return 'other'
  const hint =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    navigator.userAgent ||
    ''
  return /mac|iphone|ipad/i.test(hint) ? 'mac' : 'other'
}

let cachedPlatform: Platform | null = null

export function currentPlatform(): Platform {
  if (typeof navigator === 'undefined') return 'other'
  cachedPlatform ??= detectPlatform()
  return cachedPlatform
}

function keyName(
  e: KeyEventLike
): { name: string; isCharacter: boolean; isLetter: boolean } | null {
  const { key } = e
  if (!key || IGNORED_KEYS.has(key)) return null
  if (key === ' ') return { name: 'space', isCharacter: false, isLetter: false }
  if (key.length > 1) return { name: key.toLowerCase(), isCharacter: false, isLetter: false }
  if (/^[a-z]$/i.test(key)) return { name: key.toLowerCase(), isCharacter: true, isLetter: true }

  const physical = /^Key([A-Z])$/.exec(e.code ?? '')
  if (physical && key.charCodeAt(0) > 127) {
    return { name: physical[1].toLowerCase(), isCharacter: true, isLetter: true }
  }
  return { name: key.toLowerCase(), isCharacter: true, isLetter: false }
}

function build(mod: boolean, alt: boolean, shift: boolean, name: string): Combo {
  return `${mod ? 'mod+' : ''}${alt ? 'alt+' : ''}${shift ? 'shift+' : ''}${name}`
}

export function combosFromEvent(e: KeyEventLike, platform: Platform): Combo[] {
  const key = keyName(e)
  if (!key) return []
  if (e.getModifierState?.('AltGraph')) return []
  const shift = e.shiftKey && (key.isLetter || !key.isCharacter)

  if (platform === 'mac') {
    if (e.altKey) return []
    if (e.metaKey && e.ctrlKey) return []
    if (e.metaKey) return [build(true, false, shift, key.name)]
    if (e.ctrlKey) {
      return [build(false, true, shift, key.name), build(true, false, shift, key.name)]
    }
    return [build(false, false, shift, key.name)]
  }
  if (e.metaKey) return []
  if (e.ctrlKey && e.altKey) return []
  return [build(e.ctrlKey, e.altKey, shift, key.name)]
}

export function comboFromEvent(e: KeyEventLike, platform: Platform): Combo | null {
  return combosFromEvent(e, platform)[0] ?? null
}

export type ParsedCombo = { mod: boolean; alt: boolean; shift: boolean; key: string }

export function parseCombo(combo: Combo): ParsedCombo | null {
  const match = /^(mod\+)?(alt\+)?(shift\+)?(.+)$/.exec(combo)
  if (!match) return null
  const key = match[4]
  if (key !== key.toLowerCase() || /\s/.test(key) || key.length > 12) return null
  if (key.length > 1 && !/^[a-z0-9]+$/.test(key)) return null
  return { mod: !!match[1], alt: !!match[2], shift: !!match[3], key }
}

export function comboSteps(combo: Combo): Combo[] {
  return combo.split(' ')
}

export function isSequence(combo: Combo): boolean {
  return combo.includes(' ')
}

export function hasModifier(combo: Combo): boolean {
  return comboSteps(combo).every((step) => {
    const parsed = parseCombo(step)
    return !!parsed && (parsed.mod || parsed.alt)
  })
}

const LONE_MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'])

export function isLoneModifier(event: Pick<KeyboardEvent, 'key'>): boolean {
  return LONE_MODIFIERS.has(event.key)
}

export function isCharacterKey(combo: Combo): boolean {
  return comboSteps(combo).every((step) => {
    const parsed = parseCombo(step)
    return !!parsed && !parsed.mod && !parsed.alt && parsed.key.length === 1
  })
}

export const RESERVED_COMBOS = new Set<Combo>([
  'mod+w',
  'mod+shift+w',
  'mod+t',
  'mod+shift+t',
  'mod+n',
  'mod+shift+n',
  'mod+q',
  'mod+shift+q',
  'mod+tab',
  'mod+shift+tab',
  'mod+r',
  'mod+shift+r',
  'mod+l',
  'mod+h',
  'mod+j',
  'mod+d',
  'mod+o',
  'mod+u',
  'mod+shift+i',
  'mod+shift+j',
  'mod+shift+c',
  'mod+shift+delete',
  'mod+c',
  'mod+v',
  'mod+x',
  'mod+a',
  'mod+z',
  'mod+shift+z',
  'mod+y',
  'mod+f',
  'mod+g',
  'mod+p',
  'mod+0',
  'mod+-',
  'mod++',
  'mod+=',
  'alt+f',
  'alt+e',
  'alt+d',
  'alt+v',
  'alt+s',
  'alt+b',
  'alt+t',
  'alt+h',
  'alt+a',
  'alt+enter',
  'alt+escape',
  'alt+arrowup',
  'alt+arrowdown',
  'alt+pageup',
  'alt+pagedown',
  'alt+printscreen',
  'alt+f4',
  'alt+arrowleft',
  'alt+arrowright',
  'alt+home',
  'alt+tab',
  'alt+space',
])

export const RESERVED_KEYS = new Set([
  'tab',
  'enter',
  'escape',
  'space',
  'backspace',
  'delete',
  'f5',
  'f11',
  'f12',
])

export function isReservedCombo(combo: Combo): boolean {
  return comboSteps(combo).some((step) => {
    if (RESERVED_COMBOS.has(step)) return true
    const parsed = parseCombo(step)
    return !!parsed && !parsed.mod && !parsed.alt && !parsed.shift && RESERVED_KEYS.has(parsed.key)
  })
}

const SYMBOLS: Record<Platform, Record<string, string>> = {
  mac: {
    mod: '⌘',
    alt: '⌃',
    shift: '⇧',
    arrowup: '↑',
    arrowdown: '↓',
    arrowleft: '←',
    arrowright: '→',
    space: 'Space',
    enter: '↵',
    escape: 'Esc',
  },
  other: {
    mod: 'Ctrl',
    alt: 'Alt',
    shift: 'Shift',
    arrowup: '↑',
    arrowdown: '↓',
    arrowleft: '←',
    arrowright: '→',
    space: 'Space',
    enter: 'Enter',
    escape: 'Esc',
  },
}

export function comboParts(combo: Combo, platform: Platform = 'other'): string[] {
  const parsed = parseCombo(combo)
  if (!parsed) return [combo]
  const sym = SYMBOLS[platform]
  const parts: string[] = []
  if (parsed.mod) parts.push(sym.mod)
  if (parsed.alt) parts.push(sym.alt)
  if (parsed.shift) parts.push(sym.shift)
  const keyDisplay =
    sym[parsed.key] ?? (parsed.key.length === 1 ? parsed.key.toUpperCase() : parsed.key)
  parts.push(keyDisplay)
  return parts
}

export function comboText(
  combo: Combo,
  platform: Platform = 'other',
  sequenceSeparator = ' then '
): string {
  return comboSteps(combo)
    .map((step) => comboParts(step, platform).join(platform === 'mac' ? ' ' : '+'))
    .join(sequenceSeparator)
}

export function isLayerOpen(): boolean {
  if (typeof document === 'undefined') return false
  return Boolean(
    document.querySelector(
      '[data-state="open"][role="dialog"], [data-state="open"][role="menu"], [data-state="open"][data-radix-popper-content-wrapper]'
    )
  )
}

export function claimsPlainKeys(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false
  if (el.isContentEditable) return true
  const tag = el.tagName.toLowerCase()
  if (tag === 'textarea' || tag === 'select') return true
  if (tag === 'input') {
    const type = (el as HTMLInputElement).type?.toLowerCase()
    return !['checkbox', 'radio', 'range', 'color', 'file', 'button', 'submit', 'reset'].includes(
      type
    )
  }
  return false
}
