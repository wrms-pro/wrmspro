'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { auditDetails } from '@/lib/audit'
import {
  attachFaultCodeSchema,
  lookupFaultCodeSchema,
  searchFaultCodeSchema,
} from '../Schema/faultCodeSchema'
import { decodeGenericDtc, searchDtcDictionary, type DtcCodeEntry } from '../Lib/dtcDictionary'

/**
 * Searches the bundled generic OBD-II/DTC fault code dictionary.
 * Runs instantly in-memory with zero third-party or vendor API dependencies.
 */
export async function searchFaultCodes(query: string): Promise<DtcCodeEntry[]> {
  const parsed = searchFaultCodeSchema.safeParse({ query })
  if (!parsed.success) return []
  return searchDtcDictionary(parsed.data.query)
}

/**
 * Retrieves the full diagnostic description, symptoms, and likely causes for a DTC.
 */
export async function getFaultCodeDetails(code: string): Promise<DtcCodeEntry | null> {
  const parsed = lookupFaultCodeSchema.safeParse({ code })
  if (!parsed.success) return null
  return decodeGenericDtc(parsed.data.code)
}

/**
 * Attaches a diagnostic trouble code finding to a vehicle (and optionally to an active work order).
 */
export async function attachFaultCode(rawInput: unknown) {
  const validated = attachFaultCodeSchema.parse(rawInput)

  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        // Verify the vehicle belongs to this organization
        const vehicle = await tx.vehicle.findFirst({
          where: { id: validated.vehicleId, organizationId },
          select: { id: true, make: true, model: true },
        })
        if (!vehicle) {
          throw new Error('Vehicle not found')
        }

        if (validated.serviceRecordId) {
          const service = await tx.serviceRecord.findFirst({
            where: { id: validated.serviceRecordId, organizationId },
            select: { id: true },
          })
          if (!service) {
            throw new Error('Service record not found')
          }
        }

        const mapSeverity = (s: string) => {
          if (s === 'critical') return 'urgent'
          if (s === 'high') return 'immediate_attention'
          if (s === 'medium') return 'needs_work'
          if (s === 'low') return 'minor'
          return s
        }

        const finding = await tx.vehicleFinding.create({
          data: {
            vehicleId: validated.vehicleId,
            serviceRecordId: validated.serviceRecordId || null,
            faultCode: validated.faultCode,
            faultStatus: validated.faultStatus,
            faultModule: validated.faultModule || null,
            faultMeaning: validated.faultMeaning || null,
            faultMeaningSource: validated.faultMeaningSource || 'generic',
            severity: mapSeverity(validated.severity),
            description: validated.description,
            notes: validated.notes || null,
            status: 'open',
          },
        })

        revalidatePath(`/vehicles/${validated.vehicleId}`)
        if (validated.serviceRecordId) {
          revalidatePath(`/vehicles/${validated.vehicleId}/service/${validated.serviceRecordId}`)
        }

        return finding
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.VEHICLES },
      ],
      audit: ({ result }) => ({
        action: 'faultCode.attach',
        entity: 'VehicleFinding',
        entityId: result.id,
        details: auditDetails('finding_create', {
          description: result.description || result.faultCode || 'Fault Code',
          vehicleId: result.vehicleId,
        }),
      }),
    }
  )
}

/**
 * Lists all DTC diagnostic trouble codes recorded for a vehicle.
 */
export async function listVehicleFaultCodes(vehicleId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        return tx.vehicleFinding.findMany({
          where: {
            vehicleId,
            vehicle: { organizationId },
            faultCode: { not: null },
          },
          orderBy: { createdAt: 'desc' },
          include: {
            serviceRecord: {
              select: { id: true, title: true, invoiceNumber: true, createdAt: true },
            },
            resolvedServiceRecord: {
              select: { id: true, title: true, invoiceNumber: true, createdAt: true },
            },
          },
        })
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}

/**
 * Marks a diagnostic trouble code finding as resolved on a job.
 */
export async function resolveFaultCodeFinding(findingId: string, resolvedServiceRecordId?: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const finding = await tx.vehicleFinding.findFirst({
          where: { id: findingId, vehicle: { organizationId } },
          select: { id: true, vehicleId: true },
        })
        if (!finding) {
          throw new Error('Finding not found')
        }

        const updated = await tx.vehicleFinding.update({
          where: { id: findingId },
          data: {
            status: 'resolved',
            resolvedServiceRecordId: resolvedServiceRecordId || null,
          },
        })

        revalidatePath(`/vehicles/${finding.vehicleId}`)
        return updated
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.VEHICLES },
      ],
      audit: ({ result }) => ({
        action: 'faultCode.resolve',
        entity: 'VehicleFinding',
        entityId: result.id,
        details: auditDetails('finding_resolve', {
          description: result.description || 'DTC Fault',
        }),
      }),
    }
  )
}

export interface VehicleOptionWithWorkOrders {
  id: string
  label: string
  workOrders: Array<{
    id: string
    title: string
    status: string
  }>
}

/**
 * Retrieves vehicles with active work orders for linking diagnostic trouble codes.
 */
export async function getActiveWorkOrdersAndVehicles() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const vehicles = await tx.vehicle.findMany({
          where: { organizationId },
          select: {
            id: true,
            make: true,
            model: true,
            year: true,
            licensePlate: true,
            serviceRecords: {
              where: {
                status: { in: ['draft', 'in_progress', 'pending_approval'] },
              },
              select: {
                id: true,
                title: true,
                invoiceNumber: true,
                status: true,
              },
              orderBy: { createdAt: 'desc' },
              take: 5,
            },
          },
          orderBy: { updatedAt: 'desc' },
          take: 50,
        })

        const formatted: VehicleOptionWithWorkOrders[] = vehicles.map((v) => ({
          id: v.id,
          label: `${v.year ? `${v.year} ` : ''}${v.make} ${v.model}${v.licensePlate ? ` (${v.licensePlate})` : ''}`,
          workOrders: v.serviceRecords.map((s) => ({
            id: s.id,
            title: s.title || `Work Order #${s.invoiceNumber || s.id.slice(-6)}`,
            status: s.status,
          })),
        }))

        return formatted
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}
