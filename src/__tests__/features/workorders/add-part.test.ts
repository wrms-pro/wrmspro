/**
 * Tests for addPartToServiceRecord — recalculates totals after adding a part.
 *
 * Critical behaviour: totals must be recalculated with the record's stored
 * taxInclusive flag so inclusive records aren't broken when the user adds a
 * part. Totalling is delegated to retotalServiceRecord; the math is locked in
 * tax.test.ts and tax-exactness.test.ts. These tests prove the wiring.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

vi.mock('@/lib/db', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db: any = {
    user: { findUnique: vi.fn() },
    serviceRecord: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    servicePart: { create: vi.fn(), findMany: vi.fn() },
    serviceLabor: { findMany: vi.fn() },
    inventoryPart: { update: vi.fn(), updateMany: vi.fn() },
    // retotalServiceRecord syncs the totals to the Invoice as well now, so the
    // model has to exist here. findUnique answering null means "no invoice for
    // this record", which is the state these tests are in.
    invoice: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn() },
  }
  // withTenant declares the organisation to Postgres before the work, so the
  // stand-in has to accept that statement as well as run the callback.
  db.$executeRaw = vi.fn(async () => 1)
  // Run the transaction callback against the same mock db (tx === db).
  db.$transaction = vi.fn(async (cb: any) => cb(db))
  return { db }
})

import { getCachedSession, getCachedMembership } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { addPartToServiceRecord } from '@/features/vehicles/Actions/addPartToServiceRecord'

const mockSession = vi.mocked(getCachedSession)
const mockMembership = vi.mocked(getCachedMembership)

const ORG = 'org-1'
const USER_ID = 'user-1'
const RECORD_ID = 'sr-1'
const VEHICLE_ID = 'veh-1'

function setRecord(rec: any) {
  vi.mocked(db.serviceRecord.findFirst).mockResolvedValue(rec)
  // retotalServiceRecord re-reads the record inside the transaction.
  vi.mocked(db.serviceRecord.findUnique).mockResolvedValue(rec)
}

function setLines(partTotals: number[], laborTotals: number[]) {
  vi.mocked(db.servicePart.findMany).mockResolvedValue(
    partTotals.map((total) => ({ total })) as any
  )
  vi.mocked(db.serviceLabor.findMany).mockResolvedValue(
    laborTotals.map((total) => ({ total })) as any
  )
}

function setupAuth() {
  mockSession.mockResolvedValue({ user: { id: USER_ID, email: 'user@example.com' } } as any)
  mockMembership.mockResolvedValue({
    organizationId: ORG,
    role: 'owner',
    roleId: null,
    customRole: null,
  } as any)
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as any)
}

beforeEach(() => {
  vi.resetAllMocks()
  // resetAllMocks clears what the factory set, so both go back.
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  // resetAllMocks clears implementations, so restore the transaction runner
  // (invoke the callback with the mock db as the transaction client).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(db.$transaction).mockImplementation(async (cb: any) => cb(db))
})

describe('addPartToServiceRecord — totals recalculation', () => {
  it('calculates exclusive totals correctly when adding a part to an exclusive record', async () => {
    setupAuth()
    setRecord({
      id: RECORD_ID,
      vehicleId: VEHICLE_ID,
      subtotal: 100,
      taxRate: 25,
      taxInclusive: false,
      discountType: null,
      discountValue: 0,
    } as any)
    vi.mocked(db.servicePart.create).mockResolvedValue({ id: 'part-1' } as any)
    // After the new part is added, parts agg = 200, labor agg = 0
    setLines([200], [0])

    await addPartToServiceRecord({
      serviceRecordId: RECORD_ID,
      name: 'New Part',
      quantity: 1,
      unitPrice: 100,
      total: 100,
      unitCost: 50,
    })

    // Exclusive: subtotal=200, tax=200*0.25=50, total=250
    expect(vi.mocked(db.serviceRecord.update)).toHaveBeenCalledWith(
      expect.objectContaining({
        // Exact decimal strings, not doubles: money goes into a DECIMAL column
        // as digits so the rounding never lands at the last step before
        // storage. Same values.
        data: expect.objectContaining({
          subtotal: '200.0000',
          taxAmount: '50.0000',
          totalAmount: '250.0000',
        }),
      })
    )
  })

  it('calculates inclusive totals correctly when adding a part to an inclusive record', async () => {
    setupAuth()
    setRecord({
      id: RECORD_ID,
      vehicleId: VEHICLE_ID,
      subtotal: 125,
      taxRate: 25,
      taxInclusive: true,
      discountType: null,
      discountValue: 0,
    } as any)
    vi.mocked(db.servicePart.create).mockResolvedValue({ id: 'part-2' } as any)
    // After adding a 125 (gross) part, parts agg = 250
    setLines([250], [0])

    await addPartToServiceRecord({
      serviceRecordId: RECORD_ID,
      name: 'Inclusive Part',
      quantity: 1,
      unitPrice: 125,
      total: 125,
      unitCost: 50,
    })

    // Inclusive: gross subtotal=250, net=200, tax=50, total=250 (gross)
    const updateCall = vi.mocked(db.serviceRecord.update).mock.calls[0][0] as any
    expect(Number(updateCall.data.subtotal)).toBe(250)
    expect(Number(updateCall.data.taxAmount)).toBeCloseTo(50)
    expect(Number(updateCall.data.totalAmount)).toBeCloseTo(250)
  })

  it('respects a fixed discount when recalculating in inclusive mode', async () => {
    setupAuth()
    setRecord({
      id: RECORD_ID,
      vehicleId: VEHICLE_ID,
      subtotal: 0,
      taxRate: 10,
      taxInclusive: true,
      discountType: 'fixed',
      discountValue: 22, // 22 gross discount
    } as any)
    vi.mocked(db.servicePart.create).mockResolvedValue({ id: 'part-3' } as any)
    // After adding, parts agg = 110 (gross), labor = 0
    setLines([110], [0])

    await addPartToServiceRecord({
      serviceRecordId: RECORD_ID,
      name: 'Discounted Part',
      quantity: 1,
      unitPrice: 110,
      total: 110,
      unitCost: 50,
    })

    // Inclusive 10%, subtotal=110, discount=22, base=88, net=80, tax=8, total=88
    const updateCall = vi.mocked(db.serviceRecord.update).mock.calls[0][0] as any
    expect(Number(updateCall.data.subtotal)).toBe(110)
    expect(Number(updateCall.data.taxAmount)).toBeCloseTo(8)
    expect(Number(updateCall.data.totalAmount)).toBeCloseTo(88)
  })

  it('snapshots the unit of measure onto the created line', async () => {
    setupAuth()
    setRecord({
      id: RECORD_ID,
      vehicleId: VEHICLE_ID,
      subtotal: 0,
      taxRate: 0,
      taxInclusive: false,
      discountType: null,
      discountValue: 0,
    } as any)
    vi.mocked(db.servicePart.create).mockResolvedValue({ id: 'part-1' } as any)
    setLines([23], [0])

    await addPartToServiceRecord({
      serviceRecordId: RECORD_ID,
      name: 'Engine oil 5W-30',
      quantity: 2.5,
      unit: 'l',
      unitPrice: 9.2,
      total: 23,
      unitCost: 6,
    })

    expect(vi.mocked(db.servicePart.create)).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ quantity: 2.5, unit: 'l' }),
      })
    )
  })

  it('rejects when the service record does not belong to the org', async () => {
    setupAuth()
    setRecord(null)

    const result = await addPartToServiceRecord({
      serviceRecordId: 'other-record',
      name: 'Test',
      quantity: 1,
      unitPrice: 10,
      total: 10,
      unitCost: 5,
    })

    expect(result.success).toBe(false)
    expect(result.error).toBe('Service record not found')
    expect(vi.mocked(db.servicePart.create)).not.toHaveBeenCalled()
  })
})
