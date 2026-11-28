/**
 * Vehicle Registry Adapters
 *
 * Provides typed, resilient client implementations and response parsers for:
 * 1. NHTSA vPIC (USA public open API, VIN decoding)
 * 2. RDW Open Data (Netherlands public open data, Dutch plate lookup)
 * 3. RegCheck (ASP.NET SOAP/REST XML service; Australia, New Zealand, USA, UK, Europe)
 * 4. Statens vegvesen (Norwegian Public Roads Administration technical vehicle API)
 * 5. OpenAPI Automotive (European vehicle registry API: France, Italy, Spain, Portugal, UK)
 *
 * Implemented independently for WRMS Pro under proprietary architecture.
 */

import type { VehicleDocumentScan } from '@/features/vehicles/Actions/aiAnalyzeVehicleDocument'

export type RegistrySource = 'nhtsa' | 'rdw' | 'regcheck' | 'vegvesen' | 'openapi-automotive'

export type RegistryResult = Pick<
  VehicleDocumentScan,
  'make' | 'model' | 'year' | 'vin' | 'licensePlate' | 'color' | 'fuelType' | 'engineSize'
> & {
  inspectionDueDate?: string
  rawSource?: RegistrySource
}

const DEFAULT_TIMEOUT_MS = 9000

export const AUSTRALIAN_STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT'] as const
export type AustralianState = (typeof AUSTRALIAN_STATES)[number]

/** Capitalizes words cleanly while keeping acronyms uppercase (e.g. BMW, GT, V8). */
export function titleCase(value: string): string {
  if (!value) return ''
  return value
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word) =>
      word.length <= 3 && /^[a-z0-9]+$/.test(word)
        ? word.toUpperCase()
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ')
}

/** ISO 3779 standard VIN normalizer (17 characters, no I, O, Q). */
export function normaliseVin(value: string): string | null {
  const vin = value.trim().toUpperCase().replace(/[\s-]/g, '')
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(vin) ? vin : null
}

/** Dutch license plate normalizer (4-8 alphanumeric chars). */
export function normaliseDutchPlate(value: string): string | null {
  const plate = value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return plate.length >= 4 && plate.length <= 8 ? plate : null
}

/** Australian license plate normalizer (2-7 alphanumeric chars). */
export function normaliseAustralianPlate(value: string): string | null {
  const plate = value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return plate.length >= 2 && plate.length <= 8 ? plate : null
}

/** Norwegian license plate normalizer (typically 2 letters + 5 digits). */
export function normaliseNorwegianPlate(value: string): string | null {
  const plate = value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return plate.length >= 2 && plate.length <= 8 ? plate : null
}

// -----------------------------------------------------------------------------
// 1. NHTSA vPIC Adapter
// -----------------------------------------------------------------------------

const NHTSA_FUEL: Record<string, string> = {
  gasoline: 'gasoline',
  petrol: 'gasoline',
  diesel: 'diesel',
  electric: 'electric',
  'battery electric vehicle (bev)': 'electric',
  'plug-in hybrid electric vehicle (phev)': 'hybrid',
  'hybrid electric vehicle (hev)': 'hybrid',
}

export function parseNhtsa(payload: unknown, vin: string): RegistryResult | null {
  const row = (payload as { Results?: Array<Record<string, string>> })?.Results?.[0]
  if (!row?.Make?.trim()) return null
  const year = Number(row.ModelYear)
  const litres = Number(row.DisplacementL)
  const fuel = row.FuelTypePrimary?.toLowerCase() ?? ''
  const hybrid = /hybrid/i.test(`${row.ElectrificationLevel ?? ''} ${row.FuelTypeSecondary ?? ''}`)
  return {
    vin,
    make: titleCase(row.Make),
    ...(row.Model?.trim() ? { model: row.Model.trim() } : {}),
    ...(Number.isInteger(year) && year > 1900 ? { year } : {}),
    ...(Number.isFinite(litres) && litres > 0 ? { engineSize: `${litres.toFixed(1)}L` } : {}),
    ...(hybrid ? { fuelType: 'hybrid' } : NHTSA_FUEL[fuel] ? { fuelType: NHTSA_FUEL[fuel] } : {}),
  }
}

export async function lookupNhtsa(
  vinQuery: string,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<RegistryResult | null> {
  const vin = normaliseVin(vinQuery)
  if (!vin) return null
  const url = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`NHTSA vPIC responded ${res.status}`)
  const data = await res.json()
  return parseNhtsa(data, vin)
}

// -----------------------------------------------------------------------------
// 2. RDW Open Data Adapter (Netherlands)
// -----------------------------------------------------------------------------

const RDW_COLOURS: Record<string, string> = {
  ZWART: 'Black',
  WIT: 'White',
  GRIJS: 'Grey',
  BLAUW: 'Blue',
  ROOD: 'Red',
  GROEN: 'Green',
  GEEL: 'Yellow',
  ORANJE: 'Orange',
  BRUIN: 'Brown',
  BEIGE: 'Beige',
  PAARS: 'Purple',
  ROSE: 'Pink',
  CREME: 'Cream',
}

export function parseRdw(payload: unknown, plate: string): RegistryResult | null {
  const row = Array.isArray(payload)
    ? (payload[0] as Record<string, string> | undefined)
    : undefined
  if (!row?.merk?.trim()) return null
  const make = titleCase(row.merk)
  const trade = row.handelsbenaming?.trim() ?? ''
  const model = trade.toUpperCase().startsWith(row.merk.toUpperCase())
    ? trade.slice(row.merk.length).trim()
    : trade
  const year = Number(row.datum_eerste_toelating?.slice(0, 4))
  const cc = Number(row.cilinderinhoud)
  return {
    licensePlate: plate,
    make,
    ...(model ? { model: titleCase(model) } : {}),
    ...(Number.isInteger(year) && year > 1900 ? { year } : {}),
    ...(row.eerste_kleur && RDW_COLOURS[row.eerste_kleur]
      ? { color: RDW_COLOURS[row.eerste_kleur] }
      : {}),
    ...(Number.isFinite(cc) && cc > 0 ? { engineSize: `${(cc / 1000).toFixed(1)}L` } : {}),
  }
}

export async function lookupRdw(
  plateQuery: string,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<RegistryResult | null> {
  const plate = normaliseDutchPlate(plateQuery)
  if (!plate) return null
  const url = `https://opendata.rdw.nl/resource/m9d7-ebf2.json?kenteken=${encodeURIComponent(plate)}`
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`RDW Open Data responded ${res.status}`)
  const data = await res.json()
  return parseRdw(data, plate)
}

// -----------------------------------------------------------------------------
// 3. RegCheck Adapter (Australia, New Zealand, USA, UK, Europe)
// -----------------------------------------------------------------------------

export interface RegCheckOptions {
  username: string
  country?: string // Default 'AU'
  state?: string // Default 'NSW' for AU
  timeoutMs?: number
}

type WrappedValue = string | number | null | { CurrentTextValue?: string | number | null }

function unwrapString(val: WrappedValue | undefined): string | undefined {
  if (val === undefined || val === null) return undefined
  if (typeof val === 'string') return val.trim() || undefined
  if (typeof val === 'number') return String(val)
  if (
    typeof val === 'object' &&
    val.CurrentTextValue !== undefined &&
    val.CurrentTextValue !== null
  ) {
    return String(val.CurrentTextValue).trim() || undefined
  }
  return undefined
}

export function parseRegCheckXml(xmlText: string, plate: string): RegistryResult | null {
  // Check for vendor error message
  if (
    xmlText.includes('Your username is incorrect') ||
    xmlText.includes('No credits') ||
    xmlText.includes('Not Found')
  ) {
    if (xmlText.includes('Your username is incorrect')) {
      throw new Error('RegCheck: username is incorrect or inactive')
    }
    if (xmlText.includes('No credits')) {
      throw new Error('RegCheck: account has insufficient credits')
    }
    return null
  }

  // Extract <vehicleJson>...</vehicleJson> or parse direct JSON if present
  let jsonString: string | null = null
  const vehicleJsonMatch = xmlText.match(/<vehicleJson>([\s\S]*?)<\/vehicleJson>/i)
  if (vehicleJsonMatch?.[1]) {
    // Unescape XML entities
    jsonString = vehicleJsonMatch[1]
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&apos;/g, "'")
  } else if (xmlText.trim().startsWith('{')) {
    jsonString = xmlText.trim()
  }

  if (!jsonString) return null

  let data: Record<string, unknown>
  try {
    data = JSON.parse(jsonString) as Record<string, unknown>
  } catch {
    return null
  }

  const makeRaw =
    unwrapString(data.CarMake as WrappedValue) ||
    unwrapString(data.MakeDescription as WrappedValue) ||
    (typeof data.Description === 'string' ? data.Description.split(' ')[0] : undefined)

  if (!makeRaw) return null

  const modelRaw =
    unwrapString(data.CarModel as WrappedValue) ||
    unwrapString(data.ModelDescription as WrappedValue)

  const yearRaw = unwrapString(data.RegistrationYear as WrappedValue)
  const year = yearRaw ? parseInt(yearRaw, 10) : undefined

  const vinRaw =
    unwrapString(data.VehicleIdentificationNumber as WrappedValue) ||
    unwrapString(data.VIN as WrappedValue) ||
    unwrapString(data.VechileIdentificationNumber as WrappedValue)
  const vin = vinRaw ? (normaliseVin(vinRaw) ?? vinRaw) : undefined

  const colorRaw =
    unwrapString(data.Colour as WrappedValue) || unwrapString(data.Color as WrappedValue)
  const fuelRaw =
    unwrapString(data.FuelType as WrappedValue) || unwrapString(data.Fuel as WrappedValue)
  const engineRaw =
    unwrapString(data.EngineSize as WrappedValue) || unwrapString(data.Engine as WrappedValue)

  // Parse engine size
  let engineSize: string | undefined
  if (engineRaw) {
    const ccMatch = engineRaw.match(/(\d+)\s*cc/i)
    const litreMatch = engineRaw.match(/(\d+(?:\.\d+)?)\s*(?:l|litre|liter)/i)
    if (litreMatch) {
      engineSize = `${Number(litreMatch[1]).toFixed(1)}L`
    } else if (ccMatch) {
      const cc = parseInt(ccMatch[1], 10)
      engineSize = `${(cc / 1000).toFixed(1)}L`
    } else if (/^\d+$/.test(engineRaw)) {
      const num = parseInt(engineRaw, 10)
      if (num > 500) engineSize = `${(num / 1000).toFixed(1)}L`
      else engineSize = `${num.toFixed(1)}L`
    } else {
      engineSize = engineRaw
    }
  }

  // Map fuel type
  let fuelType: string | undefined
  if (fuelRaw) {
    const lower = fuelRaw.toLowerCase()
    if (lower.includes('diesel')) fuelType = 'diesel'
    else if (lower.includes('electric')) fuelType = 'electric'
    else if (lower.includes('hybrid')) fuelType = 'hybrid'
    else if (lower.includes('petrol') || lower.includes('gasoline') || lower.includes('unleaded'))
      fuelType = 'gasoline'
    else fuelType = lower
  }

  return {
    licensePlate: plate,
    make: titleCase(makeRaw),
    ...(modelRaw ? { model: modelRaw.trim() } : {}),
    ...(year && Number.isInteger(year) && year > 1900 ? { year } : {}),
    ...(vin ? { vin } : {}),
    ...(colorRaw ? { color: titleCase(colorRaw) } : {}),
    ...(engineSize ? { engineSize } : {}),
    ...(fuelType ? { fuelType } : {}),
  }
}

export async function lookupRegCheck(
  plateQuery: string,
  options: RegCheckOptions
): Promise<RegistryResult | null> {
  const { username, country = 'AU', state = 'NSW', timeoutMs = DEFAULT_TIMEOUT_MS } = options
  if (!username?.trim()) throw new Error('RegCheck username is required')

  const countryUpper = country.toUpperCase()
  let operation = 'CheckAustralia'
  const params = new URLSearchParams()
  params.set('RegistrationNumber', plateQuery.trim().toUpperCase())
  params.set('username', username.trim())

  if (countryUpper === 'AU') {
    operation = 'CheckAustralia'
    params.set('State', state.toUpperCase())
  } else if (countryUpper === 'NZ') {
    operation = 'CheckNewZealand'
  } else if (countryUpper === 'US') {
    operation = 'CheckUSA'
    params.set('State', state.toUpperCase())
  } else if (countryUpper === 'IE') {
    operation = 'CheckIreland'
  } else if (countryUpper === 'UK' || countryUpper === 'GB') {
    operation = 'Check'
  } else {
    operation = 'Check'
  }

  const url = `https://www.regcheck.org.uk/api/reg.asmx/${operation}?${params.toString()}`
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/xml, text/xml, */*' },
  })

  if (res.status === 404) return null
  const xml = await res.text()
  return parseRegCheckXml(xml, plateQuery.trim().toUpperCase())
}

// -----------------------------------------------------------------------------
// 4. Statens vegvesen Adapter (Norway)
// -----------------------------------------------------------------------------

export interface VegvesenOptions {
  apiKey: string
  timeoutMs?: number
}

const VEGVESEN_FUEL_MAP: Record<string, string> = {
  '1': 'gasoline', // Bensin
  '2': 'diesel', // Diesel
  '5': 'electric', // Elektrisk
}

export function parseVegvesen(data: unknown, query: string): RegistryResult | null {
  const response = data as {
    kjoretoydataListe?: Array<{
      kjoretoyId?: { kjennemerke?: string; understellsnummer?: string }
      forstegangsregistrering?: { registrertForstegangNorgeDato?: string }
      godkjenning?: {
        tekniskGodkjenning?: {
          tekniskeData?: {
            generelt?: {
              merke?: Array<{ merke?: string }>
              handelsbetegnelse?: string[]
            }
            motorOgDrivverk?: {
              motor?: Array<{
                drivstoff?: Array<{ drivstoffKode?: { kodeVerdi?: string; kodeNavn?: string } }>
                slagvolum?: number
              }>
              hybridElektriskKjoretoy?: boolean
            }
            karosseriOgLasteplan?: {
              rFarge?: Array<{ kodeNavn?: string }>
            }
          }
        }
      }
      periodiskKjoretoyKontroll?: {
        kontrollfrist?: string
      }
    }>
  }

  const row = response?.kjoretoydataListe?.[0]
  if (!row) return null

  const tech = row.godkjenning?.tekniskGodkjenning?.tekniskeData
  const make = tech?.generelt?.merke?.[0]?.merke?.trim()
  if (!make) return null

  const model = tech?.generelt?.handelsbetegnelse?.[0]?.trim()
  const yearString = row.forstegangsregistrering?.registrertForstegangNorgeDato?.slice(0, 4)
  const year = yearString ? parseInt(yearString, 10) : undefined

  const engine = tech?.motorOgDrivverk?.motor?.[0]
  const cc = engine?.slagvolum
  const engineSize = cc && Number.isFinite(cc) && cc > 0 ? `${(cc / 1000).toFixed(1)}L` : undefined

  let fuelType: string | undefined
  if (tech?.motorOgDrivverk?.hybridElektriskKjoretoy) {
    fuelType = 'hybrid'
  } else {
    const fuelKode = engine?.drivstoff?.[0]?.drivstoffKode
    if (fuelKode?.kodeVerdi && VEGVESEN_FUEL_MAP[fuelKode.kodeVerdi]) {
      fuelType = VEGVESEN_FUEL_MAP[fuelKode.kodeVerdi]
    } else if (fuelKode?.kodeNavn) {
      const name = fuelKode.kodeNavn.toLowerCase()
      if (name.includes('bensin')) fuelType = 'gasoline'
      else if (name.includes('diesel')) fuelType = 'diesel'
      else if (name.includes('elektr')) fuelType = 'electric'
    }
  }

  const color = tech?.karosseriOgLasteplan?.rFarge?.[0]?.kodeNavn
  const licensePlate = row.kjoretoyId?.kjennemerke || (normaliseVin(query) ? undefined : query)
  const vin = row.kjoretoyId?.understellsnummer || (normaliseVin(query) ? query : undefined)
  const inspectionDueDate = row.periodiskKjoretoyKontroll?.kontrollfrist

  return {
    make: titleCase(make),
    ...(model ? { model } : {}),
    ...(year && Number.isInteger(year) && year > 1900 ? { year } : {}),
    ...(vin ? { vin } : {}),
    ...(licensePlate ? { licensePlate } : {}),
    ...(color ? { color: titleCase(color) } : {}),
    ...(engineSize ? { engineSize } : {}),
    ...(fuelType ? { fuelType } : {}),
    ...(inspectionDueDate ? { inspectionDueDate } : {}),
  }
}

export async function lookupVegvesen(
  query: string,
  options: VegvesenOptions
): Promise<RegistryResult | null> {
  const { apiKey, timeoutMs = DEFAULT_TIMEOUT_MS } = options
  if (!apiKey?.trim()) throw new Error('Statens vegvesen API key is required')

  const isVin = Boolean(normaliseVin(query))
  const param = isVin
    ? `understellsnummer=${encodeURIComponent(query)}`
    : `kjennemerke=${encodeURIComponent(query)}`
  const url = `https://akfell-datautlevering.atlas.vegvesen.no/enkeltoppslag/kjoretoydata?${param}`

  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Accept: 'application/json',
      'SVV-Authorization': `Apikey ${apiKey.trim()}`,
    },
  })

  if (res.status === 204 || res.status === 404) return null
  if (res.status === 401 || res.status === 403)
    throw new Error('Statens vegvesen rejected the API key (401/403)')
  if (!res.ok) throw new Error(`Statens vegvesen responded with HTTP ${res.status}`)

  const data = await res.json()
  return parseVegvesen(data, query)
}

// -----------------------------------------------------------------------------
// 5. OpenAPI Automotive Adapter (European: FR, IT, ES, PT, GB)
// -----------------------------------------------------------------------------

export interface OpenApiAutomotiveOptions {
  token: string
  country?: 'FR' | 'IT' | 'ES' | 'PT' | 'GB'
  timeoutMs?: number
}

export function parseOpenApiAutomotive(data: unknown, plate: string): RegistryResult | null {
  const envelope = data as {
    success?: boolean
    data?: Array<Record<string, unknown>> | Record<string, unknown>
  }

  const record = Array.isArray(envelope?.data) ? envelope.data[0] : envelope?.data
  if (!record || typeof record !== 'object') return null

  const make = (record.CarMake || record.MakeDescription || record.make || '') as string
  if (!make.trim()) return null

  const model = (record.CarModel || record.ModelDescription || record.model || '') as string
  const yearRaw = (record.RegistrationYear || record.year || '') as string | number
  const year = yearRaw ? parseInt(String(yearRaw), 10) : undefined

  const vinRaw = (record.Vin ||
    record.VehicleIdentificationNumber ||
    record.VechileIdentificationNumber ||
    record.vin ||
    '') as string
  const vin = vinRaw ? (normaliseVin(vinRaw) ?? vinRaw) : undefined

  const color = (record.Colour || record.Color || record.color || '') as string
  const fuelRaw = (record.FuelType || record.Fuel || record.fuel || '') as string

  let fuelType: string | undefined
  if (fuelRaw) {
    const lower = fuelRaw.toLowerCase()
    if (lower.includes('diesel')) fuelType = 'diesel'
    else if (lower.includes('electric') || lower.includes('elettrica')) fuelType = 'electric'
    else if (lower.includes('hybrid') || lower.includes('ibrida')) fuelType = 'hybrid'
    else if (lower.includes('petrol') || lower.includes('benzina') || lower.includes('essence'))
      fuelType = 'gasoline'
    else fuelType = lower
  }

  const engineRaw = (record.EngineSize || record.engineSize || '') as string | number
  let engineSize: string | undefined
  if (engineRaw) {
    const str = String(engineRaw)
    const num = parseFloat(str)
    if (!isNaN(num) && num > 500) engineSize = `${(num / 1000).toFixed(1)}L`
    else if (!isNaN(num) && num > 0 && num <= 10) engineSize = `${num.toFixed(1)}L`
    else engineSize = str
  }

  return {
    licensePlate: plate,
    make: titleCase(make),
    ...(model.trim() ? { model: model.trim() } : {}),
    ...(year && Number.isInteger(year) && year > 1900 ? { year } : {}),
    ...(vin ? { vin } : {}),
    ...(color.trim() ? { color: titleCase(color) } : {}),
    ...(engineSize ? { engineSize } : {}),
    ...(fuelType ? { fuelType } : {}),
  }
}

export async function lookupOpenApiAutomotive(
  plateQuery: string,
  options: OpenApiAutomotiveOptions
): Promise<RegistryResult | null> {
  const { token, country = 'GB', timeoutMs = DEFAULT_TIMEOUT_MS } = options
  if (!token?.trim()) throw new Error('OpenAPI Automotive token is required')

  const countryEndpoints: Record<string, string> = {
    FR: 'FR-car',
    IT: 'IT-car',
    ES: 'ES-car',
    PT: 'PT-car',
    GB: 'UK-car',
  }
  const endpoint = countryEndpoints[country.toUpperCase()] || 'UK-car'
  const plate = plateQuery.trim().toUpperCase()
  const url = `https://automotive.openapi.com/${endpoint}/${encodeURIComponent(plate)}`

  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token.trim()}`,
    },
  })

  if (res.status === 404) return null
  if (res.status === 402) throw new Error('OpenAPI Automotive: insufficient account balance (402)')
  if (res.status === 401 || res.status === 403)
    throw new Error('OpenAPI Automotive rejected the token (401/403)')
  if (!res.ok) throw new Error(`OpenAPI Automotive responded with HTTP ${res.status}`)

  const data = await res.json()

  // Handle async pending lookup if returned by OpenAPI
  if (data && typeof data === 'object' && (data as { state?: string }).state === 'pending') {
    const id = (data as { id?: string }).id
    if (id) {
      // Poll once after a brief interval if asynchronous
      await new Promise((r) => setTimeout(r, 1200))
      const pollRes = await fetch(`https://automotive.openapi.com/check_id/${id}`, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Accept: 'application/json', Authorization: `Bearer ${token.trim()}` },
      })
      if (pollRes.ok) {
        const pollData = await pollRes.json()
        return parseOpenApiAutomotive(pollData, plate)
      }
    }
  }

  return parseOpenApiAutomotive(data, plate)
}
