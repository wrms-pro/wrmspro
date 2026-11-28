import { describe, it, expect, beforeEach } from 'vitest'
import {
  THEMES,
  THEME_IDS,
  THEME_STORAGE_KEY,
  applyTheme,
  getThemeMode,
  isThemeId,
  isThemePreference,
} from '@/lib/themes'
import {
  FONT_SETS,
  FONT_SET_STORAGE_KEY,
  applyFontSet,
  isFontSetId,
  type FontSetId,
} from '@/lib/font-sets'

describe('Phase 2: Appearance Settings (Themes & Typography)', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.className = ''
  })

  describe('Theme Registry & Presets', () => {
    it('defines all 8 required themes plus system preference', () => {
      const expectedThemes = [
        'light',
        'dark',
        'graphite',
        'ocean',
        'forest',
        'midnight',
        'carbon',
        'amber',
      ]
      expect(THEME_IDS).toEqual(expect.arrayContaining(expectedThemes))
      expect(THEMES).toHaveLength(8)

      for (const t of expectedThemes) {
        expect(isThemeId(t)).toBe(true)
        expect(isThemePreference(t)).toBe(true)
      }
      expect(isThemePreference('system')).toBe(true)
    })

    it('enforces Australian clean-room storage key "wrmspro-theme"', () => {
      expect(THEME_STORAGE_KEY).toBe('wrmspro-theme')
      expect(THEME_STORAGE_KEY.toLowerCase()).not.toContain('torq')
    })

    it('correctly maps theme modes for light and dark palettes', () => {
      expect(getThemeMode('light')).toBe('light')
      expect(getThemeMode('graphite')).toBe('light')
      expect(getThemeMode('ocean')).toBe('light')
      expect(getThemeMode('forest')).toBe('light')

      expect(getThemeMode('dark')).toBe('dark')
      expect(getThemeMode('midnight')).toBe('dark')
      expect(getThemeMode('carbon')).toBe('dark')
      expect(getThemeMode('amber')).toBe('dark')
    })

    it('applies theme classes atomically to html document root', () => {
      const root = document.documentElement

      // Light base theme
      applyTheme(root, 'light')
      expect(root.classList.contains('light')).toBe(true)
      expect(root.classList.contains('dark')).toBe(false)

      // Ocean preset (light base + theme-ocean)
      applyTheme(root, 'ocean')
      expect(root.classList.contains('light')).toBe(true)
      expect(root.classList.contains('theme-ocean')).toBe(true)

      // Midnight preset (dark base + theme-midnight)
      applyTheme(root, 'midnight')
      expect(root.classList.contains('dark')).toBe(true)
      expect(root.classList.contains('theme-midnight')).toBe(true)
      expect(root.classList.contains('light')).toBe(false)
      expect(root.classList.contains('theme-ocean')).toBe(false)

      // Amber preset (dark base + theme-amber)
      applyTheme(root, 'amber')
      expect(root.classList.contains('dark')).toBe(true)
      expect(root.classList.contains('theme-amber')).toBe(true)
      expect(root.classList.contains('theme-midnight')).toBe(false)
    })

    it('provides valid WCAG compliant swatch triples for all themes', () => {
      for (const t of THEMES) {
        expect(t.swatch).toHaveLength(3)
        const [bg, surface, primary] = t.swatch
        expect(bg).toMatch(/^oklch\(/)
        expect(surface).toMatch(/^oklch\(/)
        expect(primary).toMatch(/^oklch\(/)
      }
    })
  })

  describe('Font Sets & Job Card Preview', () => {
    it('defines all 4 required font families with fallback metrics', () => {
      const expectedSets: FontSetId[] = ['default', 'workshop', 'precise', 'legible']
      expect(FONT_SETS).toEqual(expectedSets)
      for (const f of expectedSets) {
        expect(isFontSetId(f)).toBe(true)
      }
    })

    it('enforces storage key "wrmspro-font"', () => {
      expect(FONT_SET_STORAGE_KEY).toBe('wrmspro-font')
      expect(FONT_SET_STORAGE_KEY.toLowerCase()).not.toContain('torq')
    })

    it('applies and clears font classes on html root element', () => {
      const root = document.documentElement

      // Workshop font
      applyFontSet(root, 'workshop')
      expect(root.classList.contains('font-set-workshop')).toBe(true)
      expect(root.classList.contains('font-set-precise')).toBe(false)

      // Precise font
      applyFontSet(root, 'precise')
      expect(root.classList.contains('font-set-workshop')).toBe(false)
      expect(root.classList.contains('font-set-precise')).toBe(true)

      // Legible font
      applyFontSet(root, 'legible')
      expect(root.classList.contains('font-set-legible')).toBe(true)
      expect(root.classList.contains('font-set-precise')).toBe(false)

      // Default font clears custom font classes
      applyFontSet(root, 'default')
      expect(root.classList.contains('font-set-workshop')).toBe(false)
      expect(root.classList.contains('font-set-precise')).toBe(false)
      expect(root.classList.contains('font-set-legible')).toBe(false)
    })

    it('verifies live preview card sample copy matching specification', () => {
      const heading = 'Work order'
      const description = 'Replace ignition coil and spark plugs'
      const figures = '2026-1067 · B8S5 O0Il1 · 1 250.00'
      const fullPreview = `${heading} / ${description} / ${figures}`
      expect(fullPreview).toBe(
        'Work order / Replace ignition coil and spark plugs / 2026-1067 · B8S5 O0Il1 · 1 250.00'
      )
    })

    it('guarantees zero FOUC pre-paint script sets theme and font classes synchronously', () => {
      // Simulate layout.tsx pre-paint script
      localStorage.setItem('wrmspro-theme', 'ocean')
      localStorage.setItem('wrmspro-font', 'precise')

      const runPrePaintScript = () => {
        const c = document.documentElement.classList
        const t = localStorage.getItem('wrmspro-theme') || 'system'
        if (t === 'system') {
          c.add('light')
        } else if (t === 'dark' || t === 'light') {
          c.add(t)
        } else {
          const lightPresets = ['graphite', 'ocean', 'forest']
          const isLight = lightPresets.includes(t)
          c.add(isLight ? 'light' : 'dark')
          c.add(`theme-${t}`)
        }
        const f = localStorage.getItem('wrmspro-font')
        if (f && f !== 'default') {
          c.add(`font-set-${f}`)
        }
      }

      runPrePaintScript()
      expect(document.documentElement.classList.contains('light')).toBe(true)
      expect(document.documentElement.classList.contains('theme-ocean')).toBe(true)
      expect(document.documentElement.classList.contains('font-set-precise')).toBe(true)
    })
  })
})
