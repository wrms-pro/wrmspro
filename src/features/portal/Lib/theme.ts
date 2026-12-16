/* Ported & adapted for WRMS Pro from TorqVoice (Elastic License 2.0) */

/**
 * Customer Portal themes, per-theme default accents, and WCAG ink contrast selection.
 *
 * Pure and safe for both client settings forms and server components.
 */
export const PORTAL_THEMES = ['daylight', 'garage', 'print', 'editorial', 'colour'] as const
export type PortalTheme = (typeof PORTAL_THEMES)[number]

export const DEFAULT_PORTAL_THEME: PortalTheme = 'daylight'

export function isPortalTheme(value: string | null | undefined): value is PortalTheme {
  return PORTAL_THEMES.includes(value as PortalTheme)
}

export function resolvePortalTheme(value: string | null | undefined): PortalTheme {
  return isPortalTheme(value) ? value : DEFAULT_PORTAL_THEME
}

export const PORTAL_THEME_ACCENTS: Record<PortalTheme, string> = {
  daylight: '#C2410C',
  garage: '#FFD60A',
  print: '#0F4C3A',
  editorial: '#B45309',
  colour: '#1D4ED8',
}

export const ON_ACCENT_LIGHT = '#FFFFFF'
export const ON_ACCENT_DARK = '#0C0D0E'

export function normalizeAccent(value: string | null | undefined): string | null {
  const raw = value?.trim().replace(/^#/, '') ?? ''
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toUpperCase()}`
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase()}`
  }
  return null
}

export function resolvePortalAccent(theme: PortalTheme, stored: string | null | undefined): string {
  return normalizeAccent(stored) ?? PORTAL_THEME_ACCENTS[theme]
}

function luminance(hex: string): number {
  const channel = (index: number) => {
    const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

export function onAccentFor(hex: string): string {
  const accent = normalizeAccent(hex)
  if (!accent) return ON_ACCENT_LIGHT
  return contrastRatio(accent, ON_ACCENT_LIGHT) >= contrastRatio(accent, ON_ACCENT_DARK)
    ? ON_ACCENT_LIGHT
    : ON_ACCENT_DARK
}

export interface PortalLook {
  theme: PortalTheme
  accent: string
  onAccent: string
  hoursVisible: boolean
  messagesEnabled: boolean
  showTires: boolean
  serviceRequestAlertsEmail: boolean
}

export const DEFAULT_PORTAL_LOOK: PortalLook = {
  theme: DEFAULT_PORTAL_THEME,
  accent: PORTAL_THEME_ACCENTS[DEFAULT_PORTAL_THEME],
  onAccent: onAccentFor(PORTAL_THEME_ACCENTS[DEFAULT_PORTAL_THEME]),
  hoursVisible: true,
  messagesEnabled: true,
  showTires: false,
  serviceRequestAlertsEmail: false,
}

export function portalThemeProps(look: Pick<PortalLook, 'theme' | 'accent' | 'onAccent'>): {
  'data-portal-theme': PortalTheme
  style: Record<string, string>
} {
  return {
    'data-portal-theme': look.theme,
    style: {
      '--p-accent': look.accent,
      '--p-on-accent': look.onAccent,
    },
  }
}
