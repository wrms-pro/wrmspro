import type { ClosedPeriod } from './calendar'

/**
 * Australian Public Holidays and calendar closures.
 *
 * Fetches and caches official Australian national and state/territory public holidays
 * from Nager.Date API, with fallback static dates for isolated environments.
 */

export interface NagerHoliday {
  date: string
  localName: string
  name: string
  countryCode: string
  global: boolean
  counties: string[] | null
  types: string[]
}

export interface HolidayCache {
  country: string
  fetchedAt: string | null
  years: Record<string, NagerHoliday[]>
  error?: string | null
}

export type HolidayChoices = Record<string, boolean>

export const AUSTRALIAN_REGIONS: Record<string, string> = {
  'AU-NSW': 'New South Wales',
  'AU-VIC': 'Victoria',
  'AU-QLD': 'Queensland',
  'AU-WA': 'Western Australia',
  'AU-SA': 'South Australia',
  'AU-TAS': 'Tasmania',
  'AU-ACT': 'Australian Capital Territory',
  'AU-NT': 'Northern Territory',
}

export function holidayKey(holiday: Pick<NagerHoliday, 'name'>): string {
  return holiday.name
}

export function appliesToRegion(holiday: NagerHoliday, regions: readonly string[]): boolean {
  if (holiday.global || !holiday.counties || holiday.counties.length === 0) return true
  if (regions.length === 0) return true
  return holiday.counties.some((county) => regions.includes(county))
}

/**
 * Fallback Australian public holidays for a given year (e.g. 2026/2027)
 * ensuring offline resilience and test stability.
 */
export function fallbackAustralianHolidays(year: number): NagerHoliday[] {
  return [
    {
      date: `${year}-01-01`,
      localName: "New Year's Day",
      name: "New Year's Day",
      countryCode: 'AU',
      global: true,
      counties: null,
      types: ['Public'],
    },
    {
      date: `${year}-01-26`,
      localName: 'Australia Day',
      name: 'Australia Day',
      countryCode: 'AU',
      global: true,
      counties: null,
      types: ['Public'],
    },
    {
      date: year === 2027 ? '2027-03-26' : `${year}-04-03`,
      localName: 'Good Friday',
      name: 'Good Friday',
      countryCode: 'AU',
      global: true,
      counties: null,
      types: ['Public'],
    },
    {
      date: year === 2027 ? '2027-03-29' : `${year}-04-06`,
      localName: 'Easter Monday',
      name: 'Easter Monday',
      countryCode: 'AU',
      global: true,
      counties: null,
      types: ['Public'],
    },
    {
      date: `${year}-04-25`,
      localName: 'Anzac Day',
      name: 'Anzac Day',
      countryCode: 'AU',
      global: true,
      counties: null,
      types: ['Public'],
    },
    {
      date: `${year}-12-25`,
      localName: 'Christmas Day',
      name: 'Christmas Day',
      countryCode: 'AU',
      global: true,
      counties: null,
      types: ['Public'],
    },
    {
      date: `${year}-12-26`,
      localName: 'Boxing Day',
      name: 'Boxing Day',
      countryCode: 'AU',
      global: true,
      counties: null,
      types: ['Public'],
    },
  ]
}

/**
 * Fetches public holidays from Nager.Date API with timeout and fallback.
 */
export async function fetchNagerHolidays(
  country = 'AU',
  year = new Date().getFullYear()
): Promise<NagerHoliday[]> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)

    const url = `https://date.nager.at/api/v3/publicholidays/${year}/${encodeURIComponent(country)}`
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    clearTimeout(timer)

    if (!res.ok) {
      if (country === 'AU') return fallbackAustralianHolidays(year)
      return []
    }

    const data = (await res.json()) as NagerHoliday[]
    return Array.isArray(data) ? data : []
  } catch {
    if (country === 'AU') return fallbackAustralianHolidays(year)
    return []
  }
}

/**
 * Resolves active holiday closures given the cache, choices, and selected regions.
 */
export function resolveHolidayClosures(
  cache: HolidayCache | null,
  choices: HolidayChoices,
  regions: string[],
  year: number
): ClosedPeriod[] {
  if (!cache || !cache.years[String(year)]) {
    return []
  }

  const holidays = cache.years[String(year)]
  const closures: ClosedPeriod[] = []

  for (const h of holidays) {
    if (!appliesToRegion(h, regions)) continue
    // Default is active unless explicitly turned off
    const isEnabled = choices[h.name] !== false
    if (isEnabled) {
      closures.push({
        name: h.localName || h.name,
        source: 'holiday',
        startDate: h.date,
        endDate: h.date,
      })
    }
  }

  return closures
}
