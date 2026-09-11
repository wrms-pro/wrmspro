/**
 * Theme registry.
 *
 * Every theme is a set of CSS custom properties declared in globals.css.
 * `light` and `dark` are the only two on offer, and they live on `:root` /
 * `.dark`, so the `dark:` Tailwind variant and the `.dark`-scoped utilities
 * work directly off the class this module puts on <html>.
 *
 * Five tinted presets used to sit alongside them. They were never finished --
 * only the two base themes were kept in step with the design tokens -- so a
 * preset could leave text unreadable on a surface it had not accounted for.
 * Offering a choice that is not maintained is worse than not offering it.
 */

export type ThemeId = 'light' | 'dark'

/**
 * Preset ids this app used to ship (graphite, ocean, forest, midnight,
 * carbon). They are no longer offered, but a returning browser can still have
 * one in localStorage and a stale `theme-*` class on <html>, so they are kept
 * here purely so `applyTheme` knows to strip them. `isThemeId` rejects them,
 * which is what quietly migrates an old preference onto the default.
 */
const RETIRED_THEME_CLASSES = [
  'theme-graphite',
  'theme-ocean',
  'theme-forest',
  'theme-midnight',
  'theme-carbon',
]

/** What the user picks: a theme, or "follow the OS". */
export type ThemePreference = ThemeId | 'system'

export interface ThemeDefinition {
  id: ThemeId
  mode: 'light' | 'dark'
  /** Literal colors for the settings preview: [background, surface, primary]. */
  swatch: [string, string, string]
}

export const THEMES: ThemeDefinition[] = [
  {
    id: 'light',
    mode: 'light',
    swatch: ['oklch(0.98 0.008 85)', 'oklch(0.93 0.04 80)', 'oklch(0.72 0.17 75)'],
  },
  {
    id: 'dark',
    mode: 'dark',
    swatch: ['oklch(0.12 0.01 70)', 'oklch(0.24 0.03 75)', 'oklch(0.78 0.16 80)'],
  },
]

export const THEME_IDS = THEMES.map((t) => t.id)

/** Storage key shared with the pre-hydration script in the root layout. */
export const THEME_STORAGE_KEY = 'WRMS Pro-theme'

/**
 * Light. A workshop tablet is used in daylight, and a first-time visitor
 * should not have to find the toggle before the app looks like the rest of
 * the web. Dark stays one click away and is remembered once chosen.
 */
export const DEFAULT_THEME: ThemeId = 'light'

/** Every class this module may put on <html>, so we can clear them in one go. */
export const ALL_THEME_CLASSES = [
  'light',
  'dark',
  ...THEMES.map((t) => `theme-${t.id}`),
  ...RETIRED_THEME_CLASSES,
]

export function isThemeId(value: string | null | undefined): value is ThemeId {
  return !!value && (THEME_IDS as string[]).includes(value)
}

export function isThemePreference(value: string | null | undefined): value is ThemePreference {
  return value === 'system' || isThemeId(value)
}

export function getThemeMode(id: ThemeId): 'light' | 'dark' {
  return THEMES.find((t) => t.id === id)?.mode ?? DEFAULT_THEME
}

/** The classes that make up a theme: its mode, plus a preset class when needed. */
export function getThemeClasses(id: ThemeId): string[] {
  const mode = getThemeMode(id)
  return id === mode ? [mode] : [mode, `theme-${id}`]
}

/** Swap <html> over to `id`, removing whatever theme was there before. */
export function applyTheme(root: HTMLElement, id: ThemeId) {
  root.classList.remove(...ALL_THEME_CLASSES)
  root.classList.add(...getThemeClasses(id))
}
