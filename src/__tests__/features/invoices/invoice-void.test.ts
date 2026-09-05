/**
 * Voiding an invoice.
 *
 * The two things worth pinning down are both about *not* doing something:
 * voiding must not delete the row and must not touch payments. An invoice
 * number that disappears is a gap in a sequence somebody will be asked to
 * explain, and money that changed hands is a separate fact from the document
 * that asked for it — refunding is a decision, not a side effect of tidying up.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

// `vi.hoisted`, because `import { db }` below is itself hoisted above any
// plain `const` and would run the factory while those consts were still in the
// temporal dead zone.
const { invoice, $executeRaw, $transaction } = vi.hoisted(() => ({
  invoice: { findFirst: vi.fn(), update: vi.fn() },
  $executeRaw: vi.fn(),
  $transaction: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ db: { invoice, $executeRaw, $transaction } }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

// withAuth is what turns a throw into a returned error, and the audit callback
// is part of what this action exists to produce, so both are exercised rather
// than stubbed away.
const { auditEntries } = vi.hoisted(() => ({ auditEntries: [] as unknown[] }))
vi.mock('@/lib/with-auth', () => ({
  withAuth: async (
    fn: (ctx: { organizationId: string; userId: string }) => Promise<unknown>,
    options?: { audit?: (arg: { ctx: unknown; result: unknown }) => unknown }
  ) => {
    try {
      const data = await fn({ organizationId: 'org-1', userId: 'user-1' })
      if (options?.audit) auditEntries.push(options.audit({ ctx: {}, result: data }))
      return { success: true, data }
    } catch (error) {
      return { success: false, error: (error as Error).message }
    }
  },
}))

import { db } from '@/lib/db'
import { voidInvoice } from '@/features/invoices/Actions/invoiceVoidActions'
import { assertTransition, canTransition } from '@/features/invoices/Lib/invoiceStatus'

const REASON = 'Raised against the wrong customer'

beforeEach(() => {
  vi.clearAllMocks()
  auditEntries.length = 0
  // After clearAllMocks, not before: clear wipes implementations.
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  invoice.update.mockResolvedValue({})
})

function existing(overrides: Record<string, unknown> = {}) {
  invoice.findFirst.mockResolvedValue({
    id: 'inv-1',
    status: 'issued',
    invoiceNumber: 'INV-0007',
    serviceRecordId: 'rec-1',
    payments: [],
    ...overrides,
  })
}

describe('the invoice lifecycle', () => {
  it('lets an invoice be voided from every state but void', () => {
    expect(canTransition('draft', 'void')).toBe(true)
    expect(canTransition('issued', 'void')).toBe(true)
    // A settled invoice can still turn out to have been wrong.
    expect(canTransition('paid', 'void')).toBe(true)
    expect(canTransition('void', 'void')).toBe(false)
  })

  it('does not let a voided invoice come back to life', () => {
    expect(canTransition('void', 'paid')).toBe(false)
    expect(canTransition('void', 'issued')).toBe(false)
    expect(canTransition('void', 'draft')).toBe(false)
  })

  it('names the legal moves when it refuses', () => {
    try {
      assertTransition('paid', 'issued')
      throw new Error('should have thrown')
    } catch (error) {
      expect((error as Error).message).toContain('Legal moves from paid: void.')
    }
    try {
      assertTransition('void', 'draft')
      throw new Error('should have thrown')
    } catch (error) {
      expect((error as Error).message).toContain('void is terminal.')
    }
    try {
      // A status the column could hold but the vocabulary does not know.
      assertTransition('sent', 'void')
      throw new Error('should have thrown')
    } catch (error) {
      expect((error as Error).message).toContain('is not an invoice status')
    }
  })
})

describe('voidInvoice', () => {
  it('marks the row rather than deleting it, and keeps the number', async () => {
    existing()
    const result = await voidInvoice({ invoiceId: 'inv-1', reason: REASON })

    expect(result.success).toBe(true)
    expect(invoice.update).toHaveBeenCalledTimes(1)
    const [[call]] = invoice.update.mock.calls
    expect(call.data.status).toBe('void')
    expect(call.data.voidReason).toBe(REASON)
    expect(call.data.voidedBy).toBe('user-1')
    expect(call.data.voidedAt).toBeInstanceOf(Date)
    // The number is not cleared. A gap in the sequence is the thing this
    // whole design exists to avoid.
    expect(call.data).not.toHaveProperty('invoiceNumber')
  })

  it('never writes to payments', async () => {
    existing({ payments: [{ amount: '100.0000' }] })
    await voidInvoice({ invoiceId: 'inv-1', reason: REASON, acknowledgePayments: true })

    // The mock has no payment model at all, so any attempt to touch one would
    // have thrown. Stated explicitly because "it did not do the thing" is the
    // assertion, and an absent mock is easy to mistake for an oversight.
    expect(Object.keys(db)).not.toContain('payment')
    expect(invoice.update.mock.calls[0][0].data).not.toHaveProperty('payments')
  })

  it('refuses a paid invoice until the refund is acknowledged', async () => {
    existing({ payments: [{ amount: '40.0000' }, { amount: '60.5000' }] })
    const result = await voidInvoice({ invoiceId: 'inv-1', reason: REASON })

    expect(result.success).toBe(false)
    expect(result.error).toContain('100.50')
    expect(result.error).toContain('does not refund')
    expect(invoice.update).not.toHaveBeenCalled()
  })

  it('sums what was paid exactly', async () => {
    // 0.1 + 0.2 in doubles is 0.30000000000000004, which would print as 0.30
    // here but is the same error that stops a settled invoice reading as paid.
    existing({ payments: [{ amount: '0.1000' }, { amount: '0.2000' }] })
    await voidInvoice({ invoiceId: 'inv-1', reason: REASON, acknowledgePayments: true })

    const entry = auditEntries[0] as { metadata: { paidAtVoid: string } }
    expect(entry.metadata.paidAtVoid).toBe('0.30')
  })

  it('will not accept an empty reason', async () => {
    existing()
    const result = await voidInvoice({ invoiceId: 'inv-1', reason: '  ' })

    expect(result.success).toBe(false)
    // Named, not just "it failed": a schema error and a crash on the way to
    // the schema are the same shape from out here otherwise.
    expect(result.error).toContain('Say why this invoice is being voided')
    expect(invoice.update).not.toHaveBeenCalled()
  })

  it('refuses to void an invoice that is already void', async () => {
    existing({ status: 'void' })
    const result = await voidInvoice({ invoiceId: 'inv-1', reason: 'A different reason' })

    // Not a harmless no-op: a second void would overwrite the reason and the
    // actor recorded the first time, which is the only thing the row is for.
    expect(result.success).toBe(false)
    expect(result.error).toContain('terminal')
    expect(invoice.update).not.toHaveBeenCalled()
  })

  it('records the reason in the audit log as well as on the row', async () => {
    existing()
    await voidInvoice({ invoiceId: 'inv-1', reason: REASON })

    expect(auditEntries).toHaveLength(1)
    const entry = auditEntries[0] as {
      action: string
      entityId: string
      metadata: { reason: string; invoiceNumber: string }
    }
    expect(entry.action).toBe('invoice.void')
    expect(entry.entityId).toBe('inv-1')
    expect(entry.metadata.reason).toBe(REASON)
    expect(entry.metadata.invoiceNumber).toBe('INV-0007')
  })

  it('does not find an invoice belonging to another workshop', async () => {
    invoice.findFirst.mockResolvedValue(null)
    const result = await voidInvoice({ invoiceId: 'inv-1', reason: REASON })

    expect(result.success).toBe(false)
    expect(result.error).toContain('Invoice not found')
    // The lookup is scoped, not filtered afterwards.
    expect(invoice.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'inv-1',
      organizationId: 'org-1',
    })
  })
})
