/**
 * Every service record ends up with an Invoice row.
 *
 * The Invoice split created the table and moved the *readers* across. The
 * customer's share page and the checkout route both look an invoice up by
 * token and give up without one:
 *
 *   tx.invoice.findFirst({ OR: [{ publicToken }, { serviceRecord: { publicToken } }] })
 *
 * What the split never added was anything that *writes* a row.
 * `scripts/migrate-invoices.ts` backfills whatever exists at the moment
 * somebody runs it by hand, once; nothing has created one since, and it is not
 * wired into package.json or CI.
 *
 * So a workshop raised a job, clicked Share, sent the link — and the customer
 * got a 404. `generatePublicLink` writes `ServiceRecord.publicToken` and
 * succeeds, so nothing failed anywhere the workshop could see. The Void
 * control was invisible for the same reason: the billing list only offers it
 * when the LEFT JOIN found an invoice id, and it never did.
 *
 * `retotalServiceRecord` was already the function that keeps the two in step —
 * it just skipped the sync when the row was absent, which was always. Making
 * it an upsert fixes creation and, because it runs on every edit as well as on
 * create, gives a pre-split record its invoice the next time anyone touches
 * it, with no second backfill.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ db: {} }))

import { retotalServiceRecord } from '@/features/vehicles/Lib/retotalServiceRecord'

const ORG = 'org-a'
const RECORD = 'sr-1'

/** The record as stored: two lines coming to 150.00, no tax, no discount. */
function serviceRecordRow(overrides: Record<string, unknown> = {}) {
  return {
    discountType: null,
    discountValue: 0,
    taxRate: 0,
    taxInclusive: false,
    customerId: 'cust-1',
    invoiceNumber: '2026-1001',
    invoiceDate: new Date('2026-09-01T00:00:00Z'),
    invoiceDueDate: new Date('2026-10-01T00:00:00Z'),
    manuallyPaid: false,
    ...overrides,
  }
}

function transaction(record: Record<string, unknown> | null = serviceRecordRow()) {
  const upsert = vi.fn().mockResolvedValue({})
  return {
    upsert,
    tx: {
      serviceRecord: {
        findFirst: vi.fn().mockResolvedValue(record),
        update: vi.fn().mockResolvedValue({}),
      },
      servicePart: { findMany: vi.fn().mockResolvedValue([{ total: 100 }]) },
      serviceLabor: { findMany: vi.fn().mockResolvedValue([{ total: 50 }]) },
      invoice: { upsert },
    },
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('retotalServiceRecord', () => {
  it('creates the Invoice row when the record has none', async () => {
    const { tx, upsert } = transaction()

    await retotalServiceRecord(RECORD, ORG, tx as never)

    expect(upsert, 'no invoice was written, so a share link would 404').toHaveBeenCalledTimes(1)
    const call = upsert.mock.calls[0][0] as {
      where: { serviceRecordId: string }
      create: Record<string, unknown>
    }
    expect(call.where).toEqual({ serviceRecordId: RECORD })
    expect(call.create.organizationId).toBe(ORG)
    expect(call.create.serviceRecordId).toBe(RECORD)
  })

  it('carries the identity fields the customer sees', async () => {
    const { tx, upsert } = transaction()

    await retotalServiceRecord(RECORD, ORG, tx as never)

    const created = (upsert.mock.calls[0][0] as { create: Record<string, unknown> }).create
    expect(created.invoiceNumber).toBe('2026-1001')
    expect(created.customerId).toBe('cust-1')
    expect(created.invoiceDate).toEqual(new Date('2026-09-01T00:00:00Z'))
    expect(created.invoiceDueDate).toEqual(new Date('2026-10-01T00:00:00Z'))
  })

  it('does not invent a second invoice number', async () => {
    // The number belongs to the service record until the cutover finishes.
    // Generating one here would put two different numbers on one job.
    const { tx, upsert } = transaction(serviceRecordRow({ invoiceNumber: null }))

    await retotalServiceRecord(RECORD, ORG, tx as never)

    const created = (upsert.mock.calls[0][0] as { create: Record<string, unknown> }).create
    expect(created.invoiceNumber).toBeNull()
  })

  it('leaves the lifecycle status to the schema default', async () => {
    // Deliberately not derived from the service record: `completed` is not
    // `paid`, the two vocabularies are different, and guessing lands an
    // invoice in a state no transition leaves -- which is exactly what the
    // backfill script does by writing 'sent', a status that is not in
    // INVOICE_STATUSES at all and therefore can never be voided.
    const { tx, upsert } = transaction()

    await retotalServiceRecord(RECORD, ORG, tx as never)

    const created = (upsert.mock.calls[0][0] as { create: Record<string, unknown> }).create
    expect(created.status).toBeUndefined()
  })

  it('writes the same totals to both sides', async () => {
    // 100 + 50, no tax, no discount. If the two disagree the customer's share
    // page shows the invoice's figure, because it is spread last over the
    // service record's.
    const { tx, upsert } = transaction()

    await retotalServiceRecord(RECORD, ORG, tx as never)

    const recordUpdate = vi.mocked(tx.serviceRecord.update).mock.calls[0][0] as {
      data: { totalAmount: unknown }
    }
    const call = upsert.mock.calls[0][0] as {
      create: Record<string, unknown>
      update: Record<string, unknown>
    }
    expect(String(call.create.totalAmount)).toBe(String(recordUpdate.data.totalAmount))
    expect(String(call.update.totalAmount)).toBe(String(recordUpdate.data.totalAmount))
  })

  it('writes nothing at all for a record in another workshop', async () => {
    // The ownership check is the first thing this helper does, and an upsert
    // that ran anyway would create an invoice in the caller's organisation for
    // somebody else's job.
    const { tx, upsert } = transaction(null)

    await retotalServiceRecord(RECORD, ORG, tx as never)

    expect(upsert).not.toHaveBeenCalled()
    expect(vi.mocked(tx.serviceRecord.update)).not.toHaveBeenCalled()
  })
})
