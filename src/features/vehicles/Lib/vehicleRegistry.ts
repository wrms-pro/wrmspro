import type { VehicleDocumentScan } from '../Actions/aiAnalyzeVehicleDocument'
import {
  type AustralianState,
  type OpenApiAutomotiveOptions,
  type RegCheckOptions,
  type VegvesenOptions,
  lookupNhtsa,
  lookupOpenApiAutomotive,
  lookupRdw,
  lookupRegCheck,
  lookupVegvesen,
  normaliseAustralianPlate,
  normaliseDutchPlate,
  normaliseNorwegianPlate,
  normaliseVin,
  parseNhtsa,
  parseOpenApiAutomotive,
  parseRdw,
  parseRegCheckXml,
  parseVegvesen,
  titleCase,
} from '@/features/integrations/Adapters/vehicleRegistryAdapters'

export type RegistrySource = 'nhtsa' | 'rdw' | 'regcheck' | 'vegvesen' | 'openapi-automotive'

export type RegistryResult = Pick<
  VehicleDocumentScan,
  'make' | 'model' | 'year' | 'vin' | 'licensePlate' | 'color' | 'fuelType' | 'engineSize'
> & {
  inspectionDueDate?: string
  rawSource?: RegistrySource
}

export {
  titleCase,
  normaliseVin,
  normaliseDutchPlate,
  normaliseAustralianPlate,
  normaliseNorwegianPlate,
  parseNhtsa,
  parseRdw,
  parseRegCheckXml,
  parseVegvesen,
  parseOpenApiAutomotive,
}

export interface RegistryLookupOptions {
  regcheck?: RegCheckOptions
  vegvesen?: VegvesenOptions
  openapi?: OpenApiAutomotiveOptions
  credentials?: Record<string, string | undefined>
  country?: string
  state?: AustralianState | string
  timeoutMs?: number
}

/**
 * Universal vehicle lookup across all 5 supported registries.
 *
 *  - NHTSA vPIC decodes VINs worldwide (no account needed).
 *  - RDW Open Data looks up Dutch license plates (no account needed).
 *  - RegCheck looks up Australian, New Zealand, US, UK, and European plates (account username needed).
 *  - Statens vegvesen looks up Norwegian plates and VINs with technical data (API key needed).
 *  - OpenAPI Automotive looks up European plates (IT, FR, ES, PT, GB) (token needed).
 */
export async function lookupRegistry(
  source: RegistrySource,
  query: string,
  options?: RegistryLookupOptions
): Promise<RegistryResult | null> {
  const creds = options?.credentials ?? {}

  if (source === 'nhtsa') {
    return lookupNhtsa(query, options?.timeoutMs)
  }

  if (source === 'rdw') {
    return lookupRdw(query, options?.timeoutMs)
  }

  if (source === 'regcheck') {
    const username =
      options?.regcheck?.username ||
      creds['vehicle.regcheck.username'] ||
      process.env.REGCHECK_USERNAME
    if (!username) {
      throw new Error(
        'RegCheck username is required. Please configure it in Settings -> Integrations.'
      )
    }
    const country =
      options?.country || options?.regcheck?.country || creds['vehicle.regcheck.country'] || 'AU'
    const state =
      options?.state || options?.regcheck?.state || creds['vehicle.regcheck.state'] || 'NSW'
    return lookupRegCheck(query, {
      username,
      country,
      state,
      timeoutMs: options?.timeoutMs,
    })
  }

  if (source === 'vegvesen') {
    const apiKey =
      options?.vegvesen?.apiKey || creds['vehicle.vegvesen.apiKey'] || process.env.VEGVESEN_API_KEY
    if (!apiKey) {
      throw new Error(
        'Statens vegvesen API key is required. Please configure it in Settings -> Integrations.'
      )
    }
    return lookupVegvesen(query, {
      apiKey,
      timeoutMs: options?.timeoutMs,
    })
  }

  if (source === 'openapi-automotive') {
    const token =
      options?.openapi?.token ||
      creds['vehicle.openapi.token'] ||
      process.env.OPENAPI_AUTOMOTIVE_TOKEN
    if (!token) {
      throw new Error(
        'OpenAPI Automotive token is required. Please configure it in Settings -> Integrations.'
      )
    }
    const country = (options?.country ||
      options?.openapi?.country ||
      creds['vehicle.openapi.country'] ||
      'GB') as 'FR' | 'IT' | 'ES' | 'PT' | 'GB'
    return lookupOpenApiAutomotive(query, {
      token,
      country,
      timeoutMs: options?.timeoutMs,
    })
  }

  return null
}
