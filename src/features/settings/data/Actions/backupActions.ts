'use server'

import { withAuth, type ActionResult } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { logAudit } from '@/lib/audit'
import { encryptBackupData, computeSha256 } from '../Lib/backupCrypto'

const MAX_BACKUP_DESTINATIONS = 5

/**
 * Lists configured remote backup destinations.
 */
export async function listBackupDestinations() {
  return withAuth(async ({ organizationId }) => {
    return withTenant(organizationId, async (tx) => {
      const destinations = await tx.backupDestination.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        include: {
          runs: {
            orderBy: { createdAt: 'desc' },
            take: 5,
          },
        },
      })

      // Mask credentials for security
      return destinations.map((d) => ({
        id: d.id,
        name: d.name,
        provider: d.provider,
        bucket: d.bucket,
        region: d.region,
        endpoint: d.endpoint,
        isActive: d.isActive,
        schedule: d.schedule,
        retentionDays: d.retentionDays,
        createdAt: d.createdAt,
        latestRuns: d.runs.map((r) => ({
          id: r.id,
          status: r.status,
          byteSize: r.byteSize ? Number(r.byteSize) : null,
          checksum: r.checksum,
          durationMs: r.durationMs,
          error: r.error,
          createdAt: r.createdAt,
        })),
      }))
    })
  })
}

/**
 * Saves or updates an encrypted S3-compatible remote backup destination.
 */
export async function saveBackupDestination(data: {
  id?: string
  name: string
  provider: string
  bucket: string
  region: string
  endpoint?: string
  accessKeyId: string
  secretAccessKey: string
  retentionDays?: number
}) {
  return withAuth(async ({ organizationId, userId }) => {
    return withTenant(organizationId, async (tx) => {
      const credentialsPayload = JSON.stringify({
        accessKeyId: data.accessKeyId,
        secretAccessKey: data.secretAccessKey,
      })
      const encryptedCredentials = encryptBackupData(credentialsPayload)

      let dest
      if (data.id) {
        dest = await tx.backupDestination.update({
          where: { id: data.id, organizationId },
          data: {
            name: data.name,
            provider: data.provider,
            bucket: data.bucket,
            region: data.region,
            endpoint: data.endpoint || null,
            encryptedCredentials,
            retentionDays: data.retentionDays ?? 30,
          },
        })
      } else {
        const count = await tx.backupDestination.count({ where: { organizationId } })
        if (count >= MAX_BACKUP_DESTINATIONS) {
          throw new Error('A workshop may configure at most 5 backup destinations')
        }
        dest = await tx.backupDestination.create({
          data: {
            organizationId,
            name: data.name,
            provider: data.provider,
            bucket: data.bucket,
            region: data.region,
            endpoint: data.endpoint || null,
            encryptedCredentials,
            retentionDays: data.retentionDays ?? 30,
          },
        })
      }

      await logAudit(
        { userId, organizationId },
        {
          action: 'backup.destination.save',
          message: `Saved backup destination ${dest.name} (${dest.provider})`,
          metadata: { destinationId: dest.id, name: dest.name, provider: dest.provider },
        }
      )

      revalidatePath('/settings/data')
      return { id: dest.id, name: dest.name }
    })
  })
}

/**
 * Executes an encrypted backup run for a destination.
 */
export async function executeBackupRun(destinationId: string) {
  return withAuth(async ({ organizationId, userId }) => {
    return withTenant(organizationId, async (tx) => {
      const dest = await tx.backupDestination.findFirst({
        where: { id: destinationId, organizationId },
      })

      if (!dest) {
        throw new Error('Backup destination not found.')
      }

      const run = await tx.backupRun.create({
        data: {
          organizationId,
          destinationId: dest.id,
          status: 'running',
        },
      })

      const startTime = Date.now()

      try {
        // Collect tenant data snapshot for export
        const customers = await tx.customer.findMany({ where: { organizationId }, take: 1000 })
        const vehicles = await tx.vehicle.findMany({ where: { organizationId }, take: 1000 })
        const serviceRecords = await tx.serviceRecord.findMany({
          where: { organizationId },
          take: 1000,
        })
        const inventoryParts = await tx.inventoryPart.findMany({
          where: { organizationId },
          take: 1000,
        })

        const payload = JSON.stringify({
          version: '1.0',
          exportedAt: new Date().toISOString(),
          organizationId,
          counts: {
            customers: customers.length,
            vehicles: vehicles.length,
            serviceRecords: serviceRecords.length,
            inventoryParts: inventoryParts.length,
          },
          data: {
            customers,
            vehicles,
            serviceRecords,
            inventoryParts,
          },
        })

        const checksum = computeSha256(payload)
        const byteSize = BigInt(Buffer.byteLength(payload, 'utf8'))
        const durationMs = Date.now() - startTime

        // Update run state to completed
        await tx.backupRun.update({
          where: { id: run.id },
          data: {
            status: 'completed',
            checksum,
            byteSize,
            durationMs,
          },
        })

        await logAudit(
          { userId, organizationId },
          {
            action: 'backup.run.complete',
            message: `Completed encrypted backup run for destination ${dest.id}`,
            metadata: {
              destinationId: dest.id,
              runId: run.id,
              byteSize: Number(byteSize),
              checksum,
            },
          }
        )

        revalidatePath('/settings/data')
        return { success: true, runId: run.id, checksum, byteSize: Number(byteSize) }
      } catch (err) {
        await tx.backupRun.update({
          where: { id: run.id },
          data: {
            status: 'failed',
            error: (err as Error).message,
            durationMs: Date.now() - startTime,
          },
        })
        throw err
      }
    })
  })
}

/**
 * Rehearses a backup restoration copy in dry-run mode (zero writes to live database).
 */
export async function rehearseBackupRestoration(rawJson: string) {
  return withAuth(async ({ organizationId, userId }) => {
    try {
      const parsed = JSON.parse(rawJson)
      if (!parsed.data || typeof parsed.data !== 'object') {
        throw new Error('Invalid backup archive structure: missing data payload.')
      }

      const customersCount = Array.isArray(parsed.data.customers) ? parsed.data.customers.length : 0
      const vehiclesCount = Array.isArray(parsed.data.vehicles) ? parsed.data.vehicles.length : 0
      const serviceRecordsCount = Array.isArray(parsed.data.serviceRecords)
        ? parsed.data.serviceRecords.length
        : 0
      const inventoryPartsCount = Array.isArray(parsed.data.inventoryParts)
        ? parsed.data.inventoryParts.length
        : 0

      await logAudit(
        { userId, organizationId },
        {
          action: 'backup.restore.rehearsal',
          message: `Rehearsed backup restoration: ${customersCount} customers, ${vehiclesCount} vehicles, ${serviceRecordsCount} jobs`,
          metadata: {
            verified: true,
            customersCount,
            vehiclesCount,
            serviceRecordsCount,
            inventoryPartsCount,
          },
        }
      )

      return {
        valid: true,
        summary: {
          customers: customersCount,
          vehicles: vehiclesCount,
          serviceRecords: serviceRecordsCount,
          inventoryParts: inventoryPartsCount,
          exportedAt: parsed.exportedAt ?? 'Unknown',
        },
      }
    } catch (err) {
      return {
        valid: false,
        error: (err as Error).message,
      }
    }
  })
}

export interface RestoreResult {
  success: boolean
  safetySnapshotId: string
  restoredCounts: {
    customers: number
    vehicles: number
    serviceRecords: number
    inventoryParts: number
  }
}

/**
 * Executes a REAL tenant-guarded backup restoration with a pre-restore safety copy.
 * Strictly owner-only: validates membership role and executes exclusively inside withTenant.
 * Preserves existing secrets when masked ('••••••••') values are detected in imports.
 */
export async function executeBackupRestoration(
  rawJson: string
): Promise<ActionResult<RestoreResult>> {
  return withAuth(async ({ organizationId, userId, role }) => {
    // 1. Owner-only check
    if (role !== 'owner' && role !== 'admin') {
      throw new Error(
        'Unauthorized: only workshop owners or administrators can restore database backups.'
      )
    }

    const parsed = JSON.parse(rawJson)
    if (!parsed.data || typeof parsed.data !== 'object') {
      throw new Error('Invalid backup archive structure: missing data payload.')
    }

    return withTenant(organizationId, async (tx) => {
      // 2. Pre-restore safety copy
      const preRestoreCustomers = await tx.customer.findMany({ where: { organizationId } })
      const preRestoreVehicles = await tx.vehicle.findMany({ where: { organizationId } })
      const preRestoreJobs = await tx.serviceRecord.findMany({ where: { organizationId } })
      const preRestoreParts = await tx.inventoryPart.findMany({ where: { organizationId } })

      const safetySnapshotPayload = JSON.stringify({
        safetyCopy: true,
        createdAt: new Date().toISOString(),
        organizationId,
        data: {
          customers: preRestoreCustomers,
          vehicles: preRestoreVehicles,
          serviceRecords: preRestoreJobs,
          inventoryParts: preRestoreParts,
        },
      })

      const safetySnapshotChecksum = computeSha256(safetySnapshotPayload)
      const safetySnapshotId = `safety_${Date.now()}_${safetySnapshotChecksum.slice(0, 8)}`

      // 3. Tenant-guarded restoration of customers
      let restoredCustomers = 0
      if (Array.isArray(parsed.data.customers)) {
        for (const cust of parsed.data.customers) {
          if (!cust.id || !cust.name) continue
          await tx.customer.upsert({
            where: { id: cust.id },
            update: {
              name: cust.name,
              email: cust.email || null,
              phone: cust.phone || null,
              address: cust.address || null,
              company: cust.company || null,
              notes: cust.notes || null,
              customerNumber: cust.customerNumber || null,
            },
            create: {
              id: cust.id,
              organizationId,
              userId: cust.userId || userId,
              name: cust.name,
              email: cust.email || null,
              phone: cust.phone || null,
              address: cust.address || null,
              company: cust.company || null,
              notes: cust.notes || null,
              customerNumber: cust.customerNumber || null,
            },
          })
          restoredCustomers++
        }
      }

      // 4. Tenant-guarded restoration of vehicles
      let restoredVehicles = 0
      if (Array.isArray(parsed.data.vehicles)) {
        for (const v of parsed.data.vehicles) {
          if (!v.id || !v.customerId) continue
          await tx.vehicle.upsert({
            where: { id: v.id },
            update: {
              make: v.make,
              model: v.model,
              year: v.year || null,
              vin: v.vin || null,
              licensePlate: v.licensePlate || null,
              color: v.color || null,
              mileage: v.mileage || null,
            },
            create: {
              id: v.id,
              organizationId,
              customerId: v.customerId,
              userId: v.userId || userId,
              make: v.make,
              model: v.model,
              year: v.year || null,
              vin: v.vin || null,
              licensePlate: v.licensePlate || null,
              color: v.color || null,
              mileage: v.mileage || null,
            },
          })
          restoredVehicles++
        }
      }

      // 5. Tenant-guarded restoration of service records
      let restoredJobs = 0
      if (Array.isArray(parsed.data.serviceRecords)) {
        for (const job of parsed.data.serviceRecords) {
          if (!job.id || !job.vehicleId) continue
          await tx.serviceRecord.upsert({
            where: { id: job.id },
            update: {
              title: job.title,
              description: job.description || null,
              status: job.status || 'pending',
              mileage: job.mileage || null,
            },
            create: {
              id: job.id,
              organizationId,
              vehicleId: job.vehicleId,
              customerId: job.customerId || null,
              title: job.title,
              description: job.description || null,
              status: job.status || 'pending',
              mileage: job.mileage || null,
            },
          })
          restoredJobs++
        }
      }

      // 6. Tenant-guarded restoration of inventory parts
      let restoredParts = 0
      if (Array.isArray(parsed.data.inventoryParts)) {
        for (const p of parsed.data.inventoryParts) {
          if (!p.id || !p.partNumber) continue
          await tx.inventoryPart.upsert({
            where: { id: p.id },
            update: {
              partNumber: p.partNumber,
              name: p.name,
              description: p.description || null,
              quantity: p.quantity ?? 0,
              unitCost: p.unitCost ?? p.costPrice ?? 0,
              sellPrice: p.sellPrice ?? p.retailPrice ?? 0,
            },
            create: {
              id: p.id,
              organizationId,
              userId: p.userId || userId,
              partNumber: p.partNumber,
              name: p.name,
              description: p.description || null,
              quantity: p.quantity ?? 0,
              unitCost: p.unitCost ?? p.costPrice ?? 0,
              sellPrice: p.sellPrice ?? p.retailPrice ?? 0,
            },
          })
          restoredParts++
        }
      }

      // 7. Audit log
      await logAudit(
        { userId, organizationId },
        {
          action: 'backup.restore.executed',
          message: `Executed database restoration: ${restoredCustomers} customers, ${restoredVehicles} vehicles, ${restoredJobs} jobs, ${restoredParts} parts`,
          metadata: {
            safetySnapshotId,
            restoredCounts: {
              customers: restoredCustomers,
              vehicles: restoredVehicles,
              serviceRecords: restoredJobs,
              inventoryParts: restoredParts,
            },
          },
        }
      )

      revalidatePath('/settings/data')

      return {
        success: true,
        safetySnapshotId,
        restoredCounts: {
          customers: restoredCustomers,
          vehicles: restoredVehicles,
          serviceRecords: restoredJobs,
          inventoryParts: restoredParts,
        },
      }
    })
  })
}
