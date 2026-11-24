import type { Prisma } from '@prisma/client'

/**
 * The vehicle's current reading (mileage, or engine hours) and the readings its jobs carry.
 *
 * Rules:
 * 1. A job's reading advances the vehicle's current reading when:
 *    - It has a valid reading > 0
 *    - The reading is greater than the vehicle's current mileage
 *    - No later-dated job carries a reading
 *    The vehicle records `readingJobId` and `readingBeforeJob`.
 *
 * 2. If the job that set the vehicle's reading is corrected downwards or cancelled,
 *    the vehicle's odometer rolls back to the highest of:
 *    - The job's new reading
 *    - The highest reading of any other job on the vehicle
 *    - What the vehicle read before this job set it (`readingBeforeJob`)
 *
 * 3. Direct edits by hand to the vehicle's odometer clear `readingJobId` and `readingBeforeJob`.
 */

export const VEHICLE_READING = {
  mileage: true,
  readingJobId: true,
  readingBeforeJob: true,
} as const

export interface VehicleReadingRow {
  mileage: number
  readingJobId: string | null
  readingBeforeJob: number | null
}

export interface ReadingClient {
  $queryRaw: Prisma.TransactionClient['$queryRaw']
  serviceRecord: {
    findFirst(args: {
      where: Prisma.ServiceRecordWhereInput
      select: { id: true }
    }): PromiseLike<{ id: string } | null>
    aggregate(args: {
      where: Prisma.ServiceRecordWhereInput
      _max: { mileage: true }
    }): PromiseLike<{ _max: { mileage: number | null } }>
  }
  vehicle: {
    findFirst(args: {
      where: Prisma.VehicleWhereInput
      select: typeof VEHICLE_READING
    }): PromiseLike<VehicleReadingRow | null>
    updateMany(args: {
      where: Prisma.VehicleWhereInput
      data: { mileage?: number; readingJobId?: string | null; readingBeforeJob?: number | null }
    }): PromiseLike<{ count: number }>
  }
}

export const READING_SET_BY_HAND = { readingJobId: null, readingBeforeJob: null } as const

export interface JobReading {
  organizationId: string
  vehicleId: string
  jobId: string
  jobDate: Date
  reading: number | null | undefined
  previousReading?: number | null
}

export function jobReadingDate(job: { startDateTime?: Date | null; serviceDate: Date }): Date {
  return job.startDateTime ?? job.serviceDate
}

function readingOf(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) && value > 0 ? value : null
}

function laterJobsWithReading(
  job: Pick<JobReading, 'organizationId' | 'vehicleId' | 'jobId' | 'jobDate'>
): Prisma.ServiceRecordWhereInput {
  return {
    organizationId: job.organizationId,
    vehicleId: job.vehicleId,
    id: { not: job.jobId },
    mileage: { not: null },
    OR: [
      { startDateTime: { gt: job.jobDate } },
      { startDateTime: null, serviceDate: { gt: job.jobDate } },
    ],
  }
}

export async function lockVehicleReading(
  client: Pick<ReadingClient, '$queryRaw'>,
  job: Pick<JobReading, 'organizationId' | 'vehicleId'>
): Promise<void> {
  await client.$queryRaw`
    SELECT "id" FROM "vehicles"
    WHERE "id" = ${job.vehicleId} AND "organizationId" = ${job.organizationId}
    FOR UPDATE`
}

export async function lockJobReading(
  tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
  job: { organizationId: string; jobId: string }
): Promise<{ mileage: number | null; vehicleId: string | null } | null> {
  const rows = await tx.$queryRaw<{ mileage: number | null; vehicleId: string | null }[]>`
    SELECT "mileage", "vehicleId" FROM "service_records"
    WHERE "id" = ${job.jobId} AND "organizationId" = ${job.organizationId}
    FOR UPDATE`
  return rows[0] ?? null
}

export async function applyJobReading(client: ReadingClient, job: JobReading): Promise<boolean> {
  const reading = readingOf(job.reading)
  if (
    job.previousReading !== undefined &&
    (job.previousReading ?? null) === (job.reading ?? null)
  ) {
    return false
  }
  if (reading == null && readingOf(job.previousReading) == null) {
    return false
  }

  await lockVehicleReading(client, job)

  if (readingOf(job.previousReading) != null) {
    const vehicle = await client.vehicle.findFirst({
      where: { id: job.vehicleId, organizationId: job.organizationId, readingJobId: job.jobId },
      select: VEHICLE_READING,
    })
    if (vehicle && (reading == null || reading < vehicle.mileage)) {
      return correctJobReading(client, job, reading, vehicle)
    }
  }
  if (reading == null) return false

  const later = await client.serviceRecord.findFirst({
    where: laterJobsWithReading(job),
    select: { id: true },
  })
  if (later) return false

  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await client.vehicle.findFirst({
      where: { id: job.vehicleId, organizationId: job.organizationId },
      select: VEHICLE_READING,
    })
    if (!current || current.mileage >= reading) return false
    const moved = await client.vehicle.updateMany({
      where: {
        id: job.vehicleId,
        organizationId: job.organizationId,
        mileage: current.mileage,
        readingJobId: current.readingJobId ?? null,
      },
      data: {
        mileage: reading,
        readingJobId: job.jobId,
        readingBeforeJob:
          current.readingJobId === job.jobId ? current.readingBeforeJob : current.mileage,
      },
    })
    if (moved.count > 0) return true
  }
  return false
}

async function correctJobReading(
  client: ReadingClient,
  job: JobReading,
  reading: number | null,
  vehicle: VehicleReadingRow
): Promise<boolean> {
  const others = await client.serviceRecord.aggregate({
    where: {
      organizationId: job.organizationId,
      vehicleId: job.vehicleId,
      id: { not: job.jobId },
      mileage: { gt: 0 },
    },
    _max: { mileage: true },
  })
  const floor = Math.max(vehicle.readingBeforeJob ?? 0, others._max.mileage ?? 0)
  const stillTheJobs = reading != null && reading > floor
  const target = stillTheJobs ? reading : floor

  const moved = await client.vehicle.updateMany({
    where: {
      id: job.vehicleId,
      organizationId: job.organizationId,
      readingJobId: job.jobId,
      mileage: vehicle.mileage,
    },
    data: stillTheJobs ? { mileage: target } : { mileage: target, ...READING_SET_BY_HAND },
  })
  if (moved.count === 0) return false

  const since = await client.serviceRecord.aggregate({
    where: {
      organizationId: job.organizationId,
      vehicleId: job.vehicleId,
      id: { not: job.jobId },
      mileage: { gt: target },
    },
    _max: { mileage: true },
  })
  const above = since._max.mileage
  if (above != null) {
    await client.vehicle.updateMany({
      where: { id: job.vehicleId, organizationId: job.organizationId, mileage: { lt: above } },
      data: { mileage: above, ...READING_SET_BY_HAND },
    })
  }
  return true
}

export async function forgetJobReading(
  client: Pick<ReadingClient, 'vehicle'>,
  job: { organizationId: string; jobId: string }
): Promise<void> {
  await client.vehicle.updateMany({
    where: { organizationId: job.organizationId, readingJobId: job.jobId },
    data: READING_SET_BY_HAND,
  })
}

export async function lastReadingBeforeJob(
  client: Pick<ReadingClient, 'serviceRecord'>,
  job: Pick<JobReading, 'organizationId' | 'vehicleId' | 'jobId' | 'jobDate'> & {
    vehicle: VehicleReadingRow
  }
): Promise<number | null> {
  const [later, earlier] = await Promise.all([
    client.serviceRecord.findFirst({ where: laterJobsWithReading(job), select: { id: true } }),
    client.serviceRecord.aggregate({
      where: {
        organizationId: job.organizationId,
        vehicleId: job.vehicleId,
        id: { not: job.jobId },
        mileage: { gt: 0 },
        OR: [
          { startDateTime: { lt: job.jobDate } },
          { startDateTime: null, serviceDate: { lt: job.jobDate } },
        ],
      },
      _max: { mileage: true },
    }),
  ])
  const vehicleReading =
    job.vehicle.readingJobId === job.jobId
      ? (job.vehicle.readingBeforeJob ?? 0)
      : job.vehicle.mileage
  const last = Math.max(later ? 0 : vehicleReading, earlier._max.mileage ?? 0)
  return last > 0 ? last : null
}

export const MUCH_HIGHER_READING = { distance: 100_000, hours: 5_000 } as const

export type ReadingKind = keyof typeof MUCH_HIGHER_READING

function enteredReading(entered: string): number | null {
  const text = entered.trim()
  if (text === '') return null
  const value = Number(text)
  return Number.isFinite(value) && value >= 0 ? value : null
}

export function isLowerReading(entered: string, last: number | null | undefined): boolean {
  if (last == null || last <= 0) return false
  const value = enteredReading(entered)
  return value != null && value < last
}

export function isMuchHigherReading(
  entered: string,
  last: number | null | undefined,
  kind: ReadingKind
): boolean {
  if (last == null || last <= 0) return false
  const value = enteredReading(entered)
  return value != null && value - last > MUCH_HIGHER_READING[kind]
}

export function readingNotice(
  entered: string,
  last: number | null | undefined,
  kind: ReadingKind
): 'lower' | 'higher' | null {
  if (isLowerReading(entered, last)) return 'lower'
  if (isMuchHigherReading(entered, last, kind)) return 'higher'
  return null
}

export function readingNeedsAnswer(reading: {
  value: number | null | undefined
  saved: number | null | undefined
  last: number | null | undefined
  kind: ReadingKind
  confirmed: number | null
}): boolean {
  const { value } = reading
  if (value == null || !Number.isFinite(value)) return false
  if (value === reading.saved || value === reading.confirmed) return false
  return isMuchHigherReading(String(value), reading.last, reading.kind)
}
