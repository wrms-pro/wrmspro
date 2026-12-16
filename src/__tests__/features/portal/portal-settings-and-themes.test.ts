import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockFindMany, mockIsTireHotelEnabled } = vi.hoisted(() => ({
  mockFindMany: vi.fn(),
  mockIsTireHotelEnabled: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return { ...actual, cache: (fn: unknown) => fn }
})

vi.mock('@/lib/tenant-db', () => ({
  withTenant: async (_orgId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({ appSetting: { findMany: mockFindMany } }),
}))

vi.mock('@/features/tire-hotel/Lib/tireHotelSettings', () => ({
  isTireHotelEnabled: mockIsTireHotelEnabled,
}))

import {
  DEFAULT_PORTAL_LOOK,
  DEFAULT_PORTAL_THEME,
  ON_ACCENT_DARK,
  ON_ACCENT_LIGHT,
  PORTAL_THEMES,
  PORTAL_THEME_ACCENTS,
  normalizeAccent,
  onAccentFor,
  portalThemeProps,
  resolvePortalAccent,
  resolvePortalTheme,
} from '@/features/portal/Lib/theme'
import { loadPortalLook } from '@/features/portal/Lib/portalLook.server'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'

describe('portal themes & accent contrast', () => {
  it('supports all five portal themes and falls back to daylight', () => {
    expect(PORTAL_THEMES).toEqual(['daylight', 'garage', 'print', 'editorial', 'colour'])
    expect(resolvePortalTheme('garage')).toBe('garage')
    expect(resolvePortalTheme('editorial')).toBe('editorial')
    expect(resolvePortalTheme('unknown')).toBe(DEFAULT_PORTAL_THEME)
    expect(resolvePortalTheme(null)).toBe(DEFAULT_PORTAL_THEME)
  })

  it('normalizes 3-digit and 6-digit hex accents and rejects invalid codes', () => {
    expect(normalizeAccent('#abc')).toBe('#AABBCC')
    expect(normalizeAccent('1d4ed8')).toBe('#1D4ED8')
    expect(normalizeAccent('  #C2410c ')).toBe('#C2410C')
    expect(normalizeAccent('not-a-color')).toBeNull()
    expect(normalizeAccent('#12345')).toBeNull()
    expect(resolvePortalAccent('editorial', '')).toBe(PORTAL_THEME_ACCENTS.editorial)
    expect(resolvePortalAccent('print', '#112233')).toBe('#112233')
  })

  it('chooses accessible ink on bright and dark accent colours', () => {
    expect(onAccentFor('#FFD60A')).toBe(ON_ACCENT_DARK)
    expect(onAccentFor('#14181B')).toBe(ON_ACCENT_LIGHT)
    expect(onAccentFor('#1D4ED8')).toBe(ON_ACCENT_LIGHT)
    expect(onAccentFor('invalid')).toBe(ON_ACCENT_LIGHT)
  })

  it('builds portalThemeProps attributes and custom CSS properties', () => {
    const props = portalThemeProps({
      theme: 'garage',
      accent: '#FFD60A',
      onAccent: ON_ACCENT_DARK,
    })
    expect(props['data-portal-theme']).toBe('garage')
    expect(props.style).toEqual({
      '--p-accent': '#FFD60A',
      '--p-on-accent': ON_ACCENT_DARK,
    })
  })
})

describe('loadPortalLook', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads stored theme, accent, opening hours visibility, alerts, and tyre visibility', async () => {
    mockIsTireHotelEnabled.mockResolvedValue(true)
    mockFindMany.mockResolvedValue([
      { key: SETTING_KEYS.PORTAL_THEME, value: 'editorial' },
      { key: SETTING_KEYS.PORTAL_ACCENT, value: '#0F4C3A' },
      { key: SETTING_KEYS.PORTAL_HOURS_VISIBLE, value: 'false' },
      { key: SETTING_KEYS.PORTAL_MESSAGES, value: 'false' },
      { key: SETTING_KEYS.PORTAL_SHOW_TIRES, value: 'true' },
      { key: SETTING_KEYS.SERVICE_REQUEST_ALERTS_EMAIL, value: 'true' },
    ])

    const look = await loadPortalLook('org_1')
    expect(look).toEqual({
      theme: 'editorial',
      accent: '#0F4C3A',
      onAccent: ON_ACCENT_LIGHT,
      hoursVisible: false,
      messagesEnabled: false,
      showTires: true,
      serviceRequestAlertsEmail: true,
    })
  })

  it('hides stored tyres when tyre hotel feature is off even if PORTAL_SHOW_TIRES is true', async () => {
    mockIsTireHotelEnabled.mockResolvedValue(false)
    mockFindMany.mockResolvedValue([{ key: SETTING_KEYS.PORTAL_SHOW_TIRES, value: 'true' }])

    const look = await loadPortalLook('org_2')
    expect(look.showTires).toBe(false)
    expect(look.hoursVisible).toBe(true)
    expect(look.messagesEnabled).toBe(true)
  })

  it('falls back to DEFAULT_PORTAL_LOOK on database read failure', async () => {
    mockIsTireHotelEnabled.mockRejectedValue(new Error('DB down'))
    mockFindMany.mockRejectedValue(new Error('DB down'))

    const look = await loadPortalLook('org_3')
    expect(look).toEqual(DEFAULT_PORTAL_LOOK)
  })
})
