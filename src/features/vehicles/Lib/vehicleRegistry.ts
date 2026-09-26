import type { VehicleDocumentScan } from '../Actions/aiAnalyzeVehicleDocument'

/**
 * Public vehicle registries that need no account.
 *
 *  - NHTSA vPIC decodes a VIN (any manufacturer that files with NHTSA, which
 *    covers most VINs, not only US-market cars).
 *  - RDW Open Data looks up a Dutch number plate.
 *
 * Field names were checked against live responses, not assumed. Parsing is
 * separate from fetching so it is tested against those real payloads.
 *
 * Registries that need an account (Statens vegvesen, RegCheck, OpenAPI
 * Automotive) are not here: without credentials there is nothing real to
 * call, and they show as such on Settings -> Integrations.
 */

export type RegistrySource = 'nhtsa' | 'rdw'
export type RegistryResult = Pick<VehicleDocumentScan, 'make' | 'model' | 'year' | 'vin' | 'licensePlate' | 'color' | 'fuelType' | 'engineSize'>

const TIMEOUT_MS = 8000

/** "TOYOTA" -> "Toyota", "BMW" stays "BMW" (short all-caps words are acronyms). */
export function titleCase(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (word.length <= 3 && /^[a-z]+$/.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ')
}

export function normaliseVin(value: string): string | null {
  const vin = value.trim().toUpperCase().replace(/\s+/g, '')
  // 17 characters, no I, O or Q -- the ISO 3779 alphabet.
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(vin) ? vin : null
}

export function normaliseDutchPlate(value: string): string | null {
  const plate = value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return plate.length >= 4 && plate.length <= 8 ? plate : null
}

const NHTSA_FUEL: Record<string, string> = {
  gasoline: 'gasoline',
  diesel: 'diesel',
  electric: 'electric',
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

const RDW_COLOURS: Record<string, string> = {
  ZWART: 'Black', WIT: 'White', GRIJS: 'Grey', BLAUW: 'Blue', ROOD: 'Red', GROEN: 'Green',
  GEEL: 'Yellow', ORANJE: 'Orange', BRUIN: 'Brown', BEIGE: 'Beige', PAARS: 'Purple', ROSE: 'Pink', CREME: 'Cream',
}

export function parseRdw(payload: unknown, plate: string): RegistryResult | null {
  const row = Array.isArray(payload) ? (payload[0] as Record<string, string> | undefined) : undefined
  if (!row?.merk?.trim()) return null
  const make = titleCase(row.merk)
  // The trade name repeats the make: "TOYOTA AURIS" -> "Auris".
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
    ...(row.eerste_kleur && RDW_COLOURS[row.eerste_kleur] ? { color: RDW_COLOURS[row.eerste_kleur] } : {}),
    ...(Number.isFinite(cc) && cc > 0 ? { engineSize: `${(cc / 1000).toFixed(1)}L` } : {}),
  }
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`registry responded ${res.status}`)
  return res.json()
}

export async function lookupRegistry(source: RegistrySource, query: string): Promise<RegistryResult | null> {
  if (source === 'nhtsa') {
    const vin = normaliseVin(query)
    if (!vin) return null
    return parseNhtsa(
      await getJson(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`),
      vin
    )
  }
  const plate = normaliseDutchPlate(query)
  if (!plate) return null
  return parseRdw(
    await getJson(`https://opendata.rdw.nl/resource/m9d7-ebf2.json?kenteken=${encodeURIComponent(plate)}`),
    plate
  )
}
