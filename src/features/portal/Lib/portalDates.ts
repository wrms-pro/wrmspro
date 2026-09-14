import { cache } from 'react'
import { DEFAULT_DATE_FORMAT, formatDate } from '@/lib/format'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { withTenant } from '@/lib/tenant-db'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'

/**
 * How the customer portal writes a date: the workshop's format, in the
 * workshop's time zone.
 *
 * The portal pages are server components, and they used to call
 * `toLocaleDateString()` with no arguments -- which on the server means the
 * server's locale and clock: US month-first dates, in UTC, on every invoice
 * and job a customer of a workshop in Melbourne opened. The workshop already
 * chose a format and a zone in its settings; this reads them once per
 * request (React `cache()`, keyed on the URL's org parameter, which is what
 * every page has in hand) and hands back a formatter.
 */
export const getPortalDateFormatter = cache(async (orgParam: string) => {
  const org = await resolvePortalOrg(orgParam)
  const organizationId = org?.id ?? orgParam

  let dateFormat: string = DEFAULT_DATE_FORMAT
  let timezone: string | undefined
  try {
    const rows = await withTenant(organizationId, (tx) =>
      tx.appSetting.findMany({
        where: {
          organizationId,
          key: { in: [SETTING_KEYS.DATE_FORMAT, SETTING_KEYS.TIMEZONE] },
        },
        select: { key: true, value: true },
      })
    )
    for (const row of rows) {
      if (row.key === SETTING_KEYS.DATE_FORMAT && row.value) dateFormat = row.value
      if (row.key === SETTING_KEYS.TIMEZONE && row.value) timezone = row.value
    }
  } catch {
    // An unknown workshop, or a database fault: the page will fail on its own
    // reads. A date in the default format is not the thing to fail on here.
  }

  return (date: Date | string | null | undefined): string => {
    if (!date) return ''
    return formatDate(date, dateFormat, timezone)
  }
})
