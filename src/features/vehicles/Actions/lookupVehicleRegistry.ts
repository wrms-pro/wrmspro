'use server'

import { z } from 'zod'
import { AppError } from '@/lib/errors'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withAuth } from '@/lib/with-auth'
import { lookupRegistry, normaliseDutchPlate, normaliseVin } from '../Lib/vehicleRegistry'

const input = z.object({
  source: z.enum(['nhtsa', 'rdw']),
  query: z.string().trim().min(1).max(40),
})

/**
 * Fill a vehicle's details from a public registry: a VIN through NHTSA, a
 * Dutch plate through RDW. Server-side so the browser talks only to WRMS Pro,
 * and read-only -- nothing is saved until the form is.
 */
export async function lookupVehicleRegistry(raw: unknown) {
  return withAuth(
    async () => {
      const { source, query } = input.parse(raw)
      if (source === 'nhtsa' && !normaliseVin(query)) {
        throw new AppError('VALIDATION_ERROR', 'Enter the full 17-character VIN first.')
      }
      if (source === 'rdw' && !normaliseDutchPlate(query)) {
        throw new AppError('VALIDATION_ERROR', 'Enter the number plate first.')
      }
      let result: Awaited<ReturnType<typeof lookupRegistry>>
      try {
        result = await lookupRegistry(source, query)
      } catch {
        throw new AppError(
          'CONFLICT',
          `${source === 'nhtsa' ? 'NHTSA' : 'RDW'} did not answer. Try again in a moment, or fill the details in by hand.`
        )
      }
      if (!result) {
        throw new AppError(
          'NOT_FOUND',
          source === 'nhtsa' ? 'No vehicle found for that VIN.' : 'No Dutch registration found for that plate.'
        )
      }
      return result
    },
    {
      // Looking a vehicle up is part of adding or editing one.
      requiredPermissions: [{ action: PermissionAction.CREATE, subject: PermissionSubject.VEHICLES }],
    }
  )
}
