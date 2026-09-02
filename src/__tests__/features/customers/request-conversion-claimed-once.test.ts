/**
 * A customer's service request becomes one work order, not two.
 *
 * The action read the request, threw if its status was already `converted`,
 * built a work order, and set the status at the end. The test and the write
 * were two statements, so two people converting the same request -- or one
 * person double-clicking -- both passed the test and both got a work order.
 * Each of those consumes an invoice number, and the workshop is left with two
 * identical jobs against one customer request.
 *
 * The status is now set by a conditional update that also does the checking,
 * so the database picks the winner.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn(async () => undefined),
  logAuditAfterResponse: vi.fn(),
}))
vi.mock('@/features/vehicles/Actions/createDraftServiceRecord', () => ({
  createDraftServiceRecord: vi.fn(),
}))
vi.mock('@/lib/db', () => {
  // Each query in this action now declares the tenant for itself, rather than
  // sharing one enclosing transaction -- the draft creation retries on a
  // duplicate invoice number, and a constraint violation inside a transaction
  // would abort it. `$transaction` hands back the same object, so `tx.x` and
  // `db.x` remain the one set of spies and every assertion below still reads
  // the calls it did before.
  const db: Record<string, unknown> = {
    user: { findUnique: vi.fn() },
    serviceRequest: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    serviceRecord: { update: vi.fn() },
    $executeRaw: vi.fn().mockResolvedValue(1),
  }
  db.$transaction = vi.fn(async (fn: (client: unknown) => unknown) => fn(db))
  return { db }
})

import { createWorkOrderFromRequest } from '@/features/customers/Actions/customerActions'
import { createDraftServiceRecord } from '@/features/vehicles/Actions/createDraftServiceRecord'
import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'

const ORG = 'org-1'
const REQUEST = 'req-1'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getCachedSession).mockResolvedValue({ user: { id: 'user-1' } } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    userId: 'user-1',
    organizationId: ORG,
    role: 'owner',
    roleId: null,
  } as never)
  vi.mocked(db.user.findUnique).mockResolvedValue({ id: 'user-1', isSuperAdmin: false } as never)
  vi.mocked(db.serviceRequest.findFirst).mockResolvedValue({
    id: REQUEST,
    organizationId: ORG,
    vehicleId: 'veh-1',
    status: 'pending',
    description: 'Brakes squealing',
    adminNotes: null,
    preferredDate: null,
    vehicle: { id: 'veh-1' },
  } as never)
  vi.mocked(db.serviceRequest.updateMany).mockResolvedValue({ count: 1 } as never)
  vi.mocked(db.serviceRequest.update).mockResolvedValue({ id: REQUEST } as never)
  vi.mocked(db.serviceRecord.update).mockResolvedValue({ id: 'sr-1' } as never)
  vi.mocked(createDraftServiceRecord).mockResolvedValue({
    success: true,
    data: { id: 'sr-1' },
  } as never)
})

describe('createWorkOrderFromRequest', () => {
  it('claims the request with its status in the where clause', async () => {
    await createWorkOrderFromRequest(REQUEST)

    expect(
      vi.mocked(db.serviceRequest.updateMany),
      'an update that does not exclude converted requests lets two callers both win'
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: REQUEST,
          organizationId: ORG,
          status: { not: 'converted' },
        }),
        data: { status: 'converted' },
      })
    )
  })

  it('builds no work order when another caller claimed it first', async () => {
    vi.mocked(db.serviceRequest.updateMany).mockResolvedValue({ count: 0 } as never)

    const result = await createWorkOrderFromRequest(REQUEST)

    expect(result).toMatchObject({
      success: false,
      error: 'Work order already created for this request',
    })
    expect(
      vi.mocked(createDraftServiceRecord),
      'losing the claim must stop before an invoice number is consumed'
    ).not.toHaveBeenCalled()
  })

  it('claims before it builds, so the loser never reaches the draft', async () => {
    const order: string[] = []
    vi.mocked(db.serviceRequest.updateMany).mockImplementation((async () => {
      order.push('claim')
      return { count: 1 }
    }) as never)
    vi.mocked(createDraftServiceRecord).mockImplementation((async () => {
      order.push('draft')
      return { success: true, data: { id: 'sr-1' } }
    }) as never)

    await createWorkOrderFromRequest(REQUEST)

    expect(order).toEqual(['claim', 'draft'])
  })

  it('hands the request back when the work order cannot be created', async () => {
    // Otherwise a transient failure leaves the request marked converted with
    // nothing to show for it, and the customer's request is silently lost.
    vi.mocked(createDraftServiceRecord).mockResolvedValue({
      success: false,
      error: 'database unavailable',
    } as never)

    const result = await createWorkOrderFromRequest(REQUEST)

    expect(result).toMatchObject({ success: false, error: 'database unavailable' })
    expect(vi.mocked(db.serviceRequest.updateMany)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: REQUEST, organizationId: ORG },
        data: { status: 'pending' },
      })
    )
  })

  it('records which work order the request became', async () => {
    await createWorkOrderFromRequest(REQUEST)

    expect(vi.mocked(db.serviceRequest.update)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: REQUEST },
        data: { adminNotes: 'Work Order: sr-1' },
      })
    )
  })
})
