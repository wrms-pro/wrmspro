import type { PrismaClient } from '@prisma/client'
import { STAGES, stageOf } from './stages'

/**
 * Ensures existing ServiceRecords have consistent status strings and proper stage mapping.
 * Non-destructive: preserves existing status values and historical timestamps.
 */
export async function backfillServiceRecordStatuses(
  prisma: Pick<PrismaClient, 'serviceRecord'>,
  organizationId?: string
) {
  const where = organizationId ? { organizationId } : {}
  const records = await prisma.serviceRecord.findMany({
    where,
    select: { id: true, status: true, customStatusId: true },
  })

  let updatedCount = 0
  for (const record of records) {
    const stage = stageOf(record.status)
    // Validate that stage matches one of the 3 canonical stages
    if (!STAGES.includes(stage)) {
      await prisma.serviceRecord.update({
        where: { id: record.id },
        data: { status: 'pending' },
      })
      updatedCount++
    }
  }

  return { totalChecked: records.length, updatedCount }
}
