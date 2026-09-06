/**
 * A voided invoice is not owed, and is not revenue.
 *
 * Voiding was added to the `Invoice` model and to the billing list, which grew
 * a badge for it. Nothing that computes money learned it existed, and every
 * consequence was silent — no error, no exception, just wrong numbers and, in
 * one case, a card charge:
 *
 *   - `getBillingSummary` counted a withdrawn invoice in total revenue *and*
 *     again as one more unpaid invoice, so voiding a £2,000 invoice left
 *     £2,000 of revenue and £2,000 outstanding on the page.
 *   - `queryPastDueInvoicesReport` filtered on the *service record's* status,
 *     which says nothing about the invoice, so a withdrawn invoice past its
 *     due date stayed in "past due" and in the amount owed.
 *   - `queryRevenueReport` and `queryTaxReport` never joined invoices at all.
 *     The tax one matters most: those figures get filed.
 *   - The customer portal showed it as **unpaid** — telling someone they owed
 *     money on a document that had been withdrawn.
 *   - The share link's checkout route would **take the payment**.
 *
 * The rule lives in one place now (`NOT_VOIDED` / `NOT_VOIDED_SQL`). These
 * tests hold each caller to it, because a `where` clause is exactly the kind
 * of thing that gets dropped in a refactor with nothing to notice.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { NOT_VOIDED, NOT_VOIDED_SQL } from '@/features/invoices/Lib/invoiceStatus'

describe('the rule itself', () => {
  it('keeps records that have no invoice row at all', () => {
    // Records raised before the Invoice split have no invoice, and they are
    // emphatically not voided. A filter of `invoice: { voidedAt: null }` would
    // drop every one of them and silently halve an established workshop's
    // revenue -- which is why the rule is written as a negation.
    expect(NOT_VOIDED).toEqual({ NOT: { invoice: { voidedAt: { not: null } } } })
  })

  it('is a NOT EXISTS rather than a join, so it cannot multiply rows', () => {
    // It is used inside aggregates. A LEFT JOIN that stopped being one-to-one
    // would inflate a SUM rather than fail, which is the worst way to be wrong
    // about money.
    expect(NOT_VOIDED_SQL).toMatch(/NOT EXISTS/)
    expect(NOT_VOIDED_SQL).toMatch(/"voidedAt" IS NOT NULL/)
  })
})

// --- the report queries -----------------------------------------------------

vi.mock('@/lib/db', () => ({
  db: {
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    serviceRecord: { findMany: vi.fn() },
    timeEntry: { findMany: vi.fn() },
    technician: { findMany: vi.fn() },
  },
}))

const { db } = await import('@/lib/db')
const { queryRevenueReport, queryTaxReport, queryPastDueInvoicesReport } = await import(
  '@/features/reports/Lib/reportQueries'
)

const ORG = 'org-a'
const START = new Date('2026-08-01T00:00:00Z')
const END = new Date('2026-08-31T23:59:59Z')

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(db.serviceRecord.findMany).mockResolvedValue([] as never)
})

/** The `where` the query asked the database for. */
function askedFor(): Record<string, unknown> {
  return (vi.mocked(db.serviceRecord.findMany).mock.calls[0]?.[0] as { where: never })
    ?.where as unknown as Record<string, unknown>
}

describe('report queries exclude withdrawn invoices', () => {
  it('revenue', async () => {
    await queryRevenueReport(ORG, START, END)
    expect(askedFor()).toMatchObject(NOT_VOIDED)
  })

  it('tax — the report whose figures get filed', async () => {
    await queryTaxReport(ORG, START, END)
    expect(askedFor()).toMatchObject(NOT_VOIDED)
  })

  it('past due', async () => {
    await queryPastDueInvoicesReport(ORG, new Date('2026-09-06T00:00:00Z'))
    expect(askedFor()).toMatchObject(NOT_VOIDED)
  })

  it('past due still filters on the record status too, rather than swapping one for the other', async () => {
    // The old filter was `status: { not: 'cancelled' }` on the service record.
    // It was not wrong, only unrelated -- and replacing it would quietly let
    // cancelled jobs back into the past-due list.
    await queryPastDueInvoicesReport(ORG, new Date('2026-09-06T00:00:00Z'))

    expect(askedFor()).toMatchObject({ status: { not: 'cancelled' }, ...NOT_VOIDED })
  })
})
