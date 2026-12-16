/* Ported & adapted for WRMS Pro from TorqVoice (Elastic License 2.0) */
import 'server-only'

import { cache } from 'react'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { isTireHotelEnabled } from '@/features/tire-hotel/Lib/tireHotelSettings'
import { withTenant } from '@/lib/tenant-db'
import {
  DEFAULT_PORTAL_LOOK,
  onAccentFor,
  type PortalLook,
  resolvePortalAccent,
  resolvePortalTheme,
} from './theme'

/**
 * Loads the workshop's customer portal theme, accent, and feature visibility toggles.
 * Scoped with `withTenant(organizationId, ...)` so RLS isolation holds on every request.
 */
export const loadPortalLook = cache(async (organizationId: string): Promise<PortalLook> => {
  try {
    const [rows, tireHotel] = await Promise.all([
      withTenant(organizationId, (tx) =>
        tx.appSetting.findMany({
          where: {
            organizationId,
            key: {
              in: [
                SETTING_KEYS.PORTAL_THEME,
                SETTING_KEYS.PORTAL_ACCENT,
                SETTING_KEYS.PORTAL_HOURS_VISIBLE,
                SETTING_KEYS.PORTAL_MESSAGES,
                SETTING_KEYS.PORTAL_SHOW_TIRES,
                SETTING_KEYS.SERVICE_REQUEST_ALERTS_EMAIL,
              ],
            },
          },
          select: { key: true, value: true },
        })
      ),
      isTireHotelEnabled(organizationId).catch(() => false),
    ])

    const value = (key: string) => rows.find((row) => row.key === key)?.value?.trim() || null
    const theme = resolvePortalTheme(value(SETTING_KEYS.PORTAL_THEME))
    const accent = resolvePortalAccent(theme, value(SETTING_KEYS.PORTAL_ACCENT))

    return {
      theme,
      accent,
      onAccent: onAccentFor(accent),
      hoursVisible: value(SETTING_KEYS.PORTAL_HOURS_VISIBLE) !== 'false',
      messagesEnabled: value(SETTING_KEYS.PORTAL_MESSAGES) !== 'false',
      showTires: tireHotel && value(SETTING_KEYS.PORTAL_SHOW_TIRES) !== 'false',
      serviceRequestAlertsEmail: value(SETTING_KEYS.SERVICE_REQUEST_ALERTS_EMAIL) === 'true',
    }
  } catch {
    return DEFAULT_PORTAL_LOOK
  }
})
