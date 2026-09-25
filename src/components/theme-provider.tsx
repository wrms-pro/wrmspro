'use client'

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState } from 'react'
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  type ThemeId,
  type ThemePreference,
  applyTheme,
  getThemeMode,
  isThemePreference,
} from '@/lib/themes'

interface ThemeContextType {
  /** What the user picked, which may be 'system'. */
  theme: ThemePreference
  /** The theme actually on screen ('system' already resolved). */
  resolvedTheme: ThemeId
  /** Whether the active theme is a light or a dark one. */
  mode: 'light' | 'dark'
  /** False until the stored preference has been read on the client. */
  hydrated: boolean
  setTheme: (theme: ThemePreference) => void
}

const ThemeContext = createContext<ThemeContextType>({
  theme: DEFAULT_THEME,
  resolvedTheme: DEFAULT_THEME,
  mode: getThemeMode(DEFAULT_THEME),
  hydrated: false,
  setTheme: () => {
    // Default empty implementation
  },
})

/** Background colour per mode, for the browser chrome (address bar, PWA title bar). */
const THEME_COLOR: Record<'light' | 'dark', string> = {
  light: '#fbfbfc',
  dark: '#1b2127',
}

function syncThemeColorMeta(mode: 'light' | 'dark') {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = THEME_COLOR[mode]
}

/**
 * Owns the theme class on <html>.
 *
 * The first paint is handled before React runs, by the inline script in the
 * root layout: it reads the stored preference and puts `light` or `dark` on
 * <html> so the page never flashes the wrong colours. This provider takes over
 * from there.
 *
 * It renders the default theme on both server and client for the first
 * render, and only then reads the stored preference in a layout effect --
 * before the browser paints, so nothing flickers. The previous version read
 * localStorage inside the useState initialiser, which made the server render
 * "light" and the client's first render "dark" for a dark-mode user: a
 * hydration mismatch on every page load, and a moment where components that
 * read `mode` disagreed with the document behind them.
 */
export function ThemeProvider({
  children,
  defaultTheme = DEFAULT_THEME,
}: {
  children: React.ReactNode
  defaultTheme?: ThemePreference
}) {
  const [theme, setThemeState] = useState<ThemePreference>(defaultTheme)
  const [hydrated, setHydrated] = useState(false)

  // Adopt whatever the pre-hydration script chose, then the stored value.
  useLayoutEffect(() => {
    let initial: ThemePreference = defaultTheme
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY)
      if (isThemePreference(stored)) initial = stored
    } catch {
      // Storage can be unavailable (private mode, blocked). The class the
      // inline script put on <html> is then the best information there is.
      const root = document.documentElement
      if (root.classList.contains('dark')) initial = 'dark'
      else if (root.classList.contains('light')) initial = 'light'
    }
    setThemeState(initial)
    setHydrated(true)
  }, [defaultTheme])

  // Paint and persist -- but only once the stored preference has been read,
  // or the default would overwrite it before it was ever looked at.
  useEffect(() => {
    if (!hydrated) return
    const root = document.documentElement
    // A child layout can set data-force-theme to override the user preference
    if (!root.hasAttribute('data-force-theme')) {
      applyTheme(root, theme)
      syncThemeColorMeta(getThemeMode(theme))
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Not persisted; the choice still holds for this page.
    }
  }, [theme, hydrated])

  const setTheme = useCallback((next: ThemePreference) => setThemeState(next), [])

  return (
    <ThemeContext.Provider
      value={{ theme, resolvedTheme: theme, mode: getThemeMode(theme), hydrated, setTheme }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

export const useTheme = () => useContext(ThemeContext)
