'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import {
  fetchNagerHolidays,
  fallbackAustralianHolidays,
  type HolidayCache,
  type HolidayChoices,
} from '../Lib/holidays'
import { fetchIcs } from '../Lib/icsFetch.server'

const MANAGE = [{ action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS }]

function revalidate() {
  revalidatePath('/settings/opening-hours')
  revalidatePath('/workboard')
  revalidatePath('/book')
}

export async function getHolidaySettings() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const rows = await tx.appSetting.findMany({
          where: {
            organizationId,
            key: {
              in: [
                SETTING_KEYS.CLOSURES_ENABLED,
                SETTING_KEYS.HOLIDAY_COUNTRY,
                SETTING_KEYS.HOLIDAY_REGIONS,
                SETTING_KEYS.HOLIDAY_CHOICES,
                SETTING_KEYS.HOLIDAY_CACHE,
                SETTING_KEYS.HOLIDAY_FEEDS,
              ],
            },
          },
        })

        const map = new Map(rows.map((r) => [r.key, r.value]))
        const closuresEnabled = map.get(SETTING_KEYS.CLOSURES_ENABLED) !== 'false'
        const country = map.get(SETTING_KEYS.HOLIDAY_COUNTRY) || 'AU'

        let regions: string[] = ['AU-NSW']
        try {
          const raw = map.get(SETTING_KEYS.HOLIDAY_REGIONS)
          if (raw) regions = JSON.parse(raw)
        } catch {
          regions = ['AU-NSW']
        }

        let choices: HolidayChoices = {}
        try {
          const raw = map.get(SETTING_KEYS.HOLIDAY_CHOICES)
          if (raw) choices = JSON.parse(raw)
        } catch {
          choices = {}
        }

        let cache: HolidayCache | null = null
        try {
          const raw = map.get(SETTING_KEYS.HOLIDAY_CACHE)
          if (raw) cache = JSON.parse(raw)
        } catch {
          cache = null
        }

        let feeds: Array<{ url: string; name?: string }> = []
        try {
          const raw = map.get(SETTING_KEYS.HOLIDAY_FEEDS)
          if (raw) feeds = JSON.parse(raw)
        } catch {
          feeds = []
        }

        return {
          closuresEnabled,
          country,
          regions,
          choices,
          cache,
          feeds,
        }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function saveHolidayChoices(choices: HolidayChoices) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.HOLIDAY_CHOICES } },
          create: {
            userId,
            organizationId,
            key: SETTING_KEYS.HOLIDAY_CHOICES,
            value: JSON.stringify(choices),
          },
          update: {
            value: JSON.stringify(choices),
          },
        })

        revalidate()
        return choices
      }),
    {
      requiredPermissions: MANAGE,
      audit: () => ({
        action: 'settings.holidays.updateChoices',
        entity: 'AppSetting',
        entityId: SETTING_KEYS.HOLIDAY_CHOICES,
        message: 'Updated active public holiday choices',
      }),
    }
  )
}

export async function saveHolidayRegions(regions: string[]) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.HOLIDAY_REGIONS } },
          create: {
            userId,
            organizationId,
            key: SETTING_KEYS.HOLIDAY_REGIONS,
            value: JSON.stringify(regions),
          },
          update: {
            value: JSON.stringify(regions),
          },
        })

        revalidate()
        return regions
      }),
    {
      requiredPermissions: MANAGE,
      audit: () => ({
        action: 'settings.holidays.updateRegions',
        entity: 'AppSetting',
        entityId: SETTING_KEYS.HOLIDAY_REGIONS,
        message: `Updated public holiday state/territory regions: ${regions.join(', ')}`,
      }),
    }
  )
}

export async function refreshPublicHolidays() {
  return withAuth(
    async ({ userId, organizationId }) => {
      const currentYear = new Date().getFullYear()
      const nextYear = currentYear + 1

      const [curHolidays, nextHolidays] = await Promise.all([
        fetchNagerHolidays('AU', currentYear),
        fetchNagerHolidays('AU', nextYear),
      ])

      const cache: HolidayCache = {
        country: 'AU',
        fetchedAt: new Date().toISOString(),
        years: {
          [String(currentYear)]:
            curHolidays.length > 0 ? curHolidays : fallbackAustralianHolidays(currentYear),
          [String(nextYear)]:
            nextHolidays.length > 0 ? nextHolidays : fallbackAustralianHolidays(nextYear),
        },
      }

      return withTenant(organizationId, async (tx) => {
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.HOLIDAY_CACHE } },
          create: {
            userId,
            organizationId,
            key: SETTING_KEYS.HOLIDAY_CACHE,
            value: JSON.stringify(cache),
          },
          update: {
            value: JSON.stringify(cache),
          },
        })

        revalidate()
        return cache
      })
    },
    {
      requiredPermissions: MANAGE,
      audit: () => ({
        action: 'settings.holidays.refresh',
        entity: 'AppSetting',
        entityId: SETTING_KEYS.HOLIDAY_CACHE,
        message: 'Refreshed Australian public holidays from Nager.Date',
      }),
    }
  )
}

export async function addHolidayFeed(url: string, name?: string) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const icsContent = await fetchIcs(url)

      return withTenant(organizationId, async (tx) => {
        const row = await tx.appSetting.findUnique({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.HOLIDAY_FEEDS } },
        })

        let feeds: Array<{ url: string; name?: string; cachedIcs?: string }> = []
        if (row?.value) {
          try {
            feeds = JSON.parse(row.value)
          } catch {
            feeds = []
          }
        }

        const existingIdx = feeds.findIndex((f) => f.url === url)
        const entry = { url, name: name || 'External Calendar', cachedIcs: icsContent }

        if (existingIdx >= 0) {
          feeds[existingIdx] = entry
        } else {
          feeds.push(entry)
        }

        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.HOLIDAY_FEEDS } },
          create: {
            userId,
            organizationId,
            key: SETTING_KEYS.HOLIDAY_FEEDS,
            value: JSON.stringify(feeds),
          },
          update: {
            value: JSON.stringify(feeds),
          },
        })

        revalidate()
        return feeds
      })
    },
    {
      requiredPermissions: MANAGE,
      audit: () => ({
        action: 'settings.holidays.addFeed',
        entity: 'AppSetting',
        entityId: SETTING_KEYS.HOLIDAY_FEEDS,
        message: `Subscribed to holiday calendar feed: ${url}`,
      }),
    }
  )
}

export async function removeHolidayFeed(url: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const row = await tx.appSetting.findUnique({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.HOLIDAY_FEEDS } },
        })

        if (!row?.value) return { url }

        let feeds: Array<{ url: string; name?: string; cachedIcs?: string }> = []
        try {
          feeds = JSON.parse(row.value)
        } catch {
          feeds = []
        }

        feeds = feeds.filter((f) => f.url !== url)

        await tx.appSetting.update({
          where: { organizationId_key: { organizationId, key: SETTING_KEYS.HOLIDAY_FEEDS } },
          data: { value: JSON.stringify(feeds) },
        })

        revalidate()
        return { url }
      }),
    {
      requiredPermissions: MANAGE,
      audit: () => ({
        action: 'settings.holidays.removeFeed',
        entity: 'AppSetting',
        entityId: SETTING_KEYS.HOLIDAY_FEEDS,
        message: `Removed holiday calendar feed: ${url}`,
      }),
    }
  )
}
