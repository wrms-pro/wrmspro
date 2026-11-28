import { describe, it, expect } from 'vitest'
import { SETTINGS_CATEGORIES, SETTINGS_PAGES } from '@/features/settings/Lib/settingsPages'
import * as fs from 'fs'
import * as path from 'path'

describe('Appearance Settings Navigation Grouping', () => {
  it('places Appearance in its own distinct category, outside Localization/General', () => {
    expect(SETTINGS_CATEGORIES).toContain('appearance')

    const appearancePage = SETTINGS_PAGES.find((p) => p.key === 'appearance')
    expect(appearancePage).toBeDefined()
    expect(appearancePage?.category).toBe('appearance')

    const localizationPage = SETTINGS_PAGES.find((p) => p.key === 'localization')
    expect(localizationPage).toBeDefined()
    expect(localizationPage?.category).toBe('general')
    expect(appearancePage?.category).not.toBe(localizationPage?.category)
  })

  it('defines appearance category label across all 12 locales', () => {
    const locales = ['en', 'de', 'es', 'fr', 'it', 'lt', 'nb', 'nl', 'pl', 'pt-BR', 'ru', 'tr']

    for (const loc of locales) {
      const filePath = path.join(process.cwd(), 'messages', loc, 'settings.json')
      expect(fs.existsSync(filePath)).toBe(true)
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'))
      expect(data.nav?.categories?.appearance).toBeDefined()
      expect(typeof data.nav.categories.appearance).toBe('string')
      expect(data.nav.categories.appearance.length).toBeGreaterThan(0)
    }
  })
})
