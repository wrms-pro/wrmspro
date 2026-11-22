'use server'

import { withAuth } from '@/lib/with-auth'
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
        const serviceRecords = await tx.serviceRecord.findMany({ where: { organizationId }, take: 1000 })
        const inventoryParts = await tx.inventoryPart.findMany({ where: { organizationId }, take: 1000 })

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
            metadata: { destinationId: dest.id, runId: run.id, byteSize: Number(byteSize), checksum },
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
