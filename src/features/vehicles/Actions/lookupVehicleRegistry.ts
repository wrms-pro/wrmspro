'use server'

import { z } from 'zod'
import { AppError } from '@/lib/errors'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import { isDemoContext } from '@/lib/api-demo-guard'
import {
  lookupRegistry,
  normaliseAustralianPlate,
  normaliseDutchPlate,
  normaliseNorwegianPlate,
  normaliseVin,
  type RegistryResult,
  type RegistrySource,
} from '../Lib/vehicleRegistry'

const inputSchema = z.object({
  source: z.enum(['nhtsa', 'rdw', 'regcheck', 'vegvesen', 'openapi-automotive']),
  query: z.string().trim().min(1).max(50),
  country: z.string().trim().max(10).optional(),
  state: z.string().trim().max(10).optional(),
})

/**
 * Fill vehicle details from an integrated vehicle registry:
 *  - NHTSA (VIN decoding, worldwide)
 *  - RDW (Netherlands plate lookup)
 *  - RegCheck (Australia, NZ, USA, UK, Europe plate lookup)
 *  - Statens vegvesen (Norway technical plate & VIN lookup)
 *  - OpenAPI Automotive (France, Italy, Spain, Portugal, UK plate lookup)
 */
export async function lookupVehicleRegistry(raw: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const { source, query, country, state } = inputSchema.parse(raw)

      if (await isDemoContext(organizationId)) {
        const mockResult: RegistryResult = {
          make: 'Toyota',
          model: 'Hilux',
          year: 2022,
          licensePlate: query.toUpperCase(),
          color: 'Silver',
          fuelType: 'Diesel',
          engineSize: '2.8L',
          rawSource: source as RegistrySource,
        }
        return mockResult
      }

      if (source === 'nhtsa' && !normaliseVin(query)) {
        throw new AppError('VALIDATION_ERROR', 'Enter the full 17-character VIN first.')
      }
      if (source === 'rdw' && !normaliseDutchPlate(query)) {
        throw new AppError('VALIDATION_ERROR', 'Enter a valid Dutch number plate (e.g. 12-AB-34).')
      }
      if (source === 'regcheck' && !normaliseAustralianPlate(query)) {
        throw new AppError('VALIDATION_ERROR', 'Enter a valid registration number first.')
      }
      if (source === 'vegvesen' && !normaliseNorwegianPlate(query) && !normaliseVin(query)) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Enter a valid Norwegian license plate or 17-character VIN.'
        )
      }

      // Read tenant integration settings for vehicle providers
      const settingsRows = await withTenant(organizationId, (tx) =>
        tx.appSetting.findMany({
          where: {
            organizationId,
            key: { startsWith: 'vehicle.' },
          },
          select: { key: true, value: true },
        })
      )
      const credentials = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]))

      let result: Awaited<ReturnType<typeof lookupRegistry>>
      try {
        result = await lookupRegistry(source as RegistrySource, query, {
          credentials,
          country,
          state,
        })
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        if (
          message.includes('required') ||
          message.includes('configure') ||
          message.includes('API key') ||
          message.includes('username')
        ) {
          throw new AppError('VALIDATION_ERROR', message)
        }
        throw new AppError(
          'CONFLICT',
          `Registry lookup via ${source.toUpperCase()} failed. ${message}`
        )
      }

      if (!result) {
        const notFoundMessage: Record<RegistrySource, string> = {
          nhtsa: 'No vehicle found for that VIN in the NHTSA database.',
          rdw: 'No registration found for that plate in RDW Open Data.',
          regcheck: 'No registration found for that plate in RegCheck.',
          vegvesen: 'No vehicle found for that plate or VIN in Statens vegvesen.',
          'openapi-automotive': 'No vehicle found for that plate in OpenAPI Automotive.',
        }
        throw new AppError('NOT_FOUND', notFoundMessage[source as RegistrySource])
      }

      return result
    },
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.VEHICLES },
      ],
    }
  )
}
