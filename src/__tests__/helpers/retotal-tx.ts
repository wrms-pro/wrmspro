/**
 * Fill in the models `retotalServiceRecord` reads, for tests that mock `$transaction`.
 *
 * `createServiceRecord` and `updateServiceRecord` re-total from the stored
 * lines before their transaction closes, because `serviceSchema` accepts
 * subtotal/taxAmount/discountAmount/totalAmount from the browser and those
 * paths previously stored them as given.
 *
 * Tests written before that pass a `tx` containing only the model they assert
 * on. Rather than teaching each of them about totalling — which is not what
 * they are testing — this supplies the three models the helper touches, with
 * `findFirst` answering null so the re-total is a no-op and every existing
 * assertion still holds.
 *
 * A test that *does* care about the totals should build its own `tx`; see
 * `service-record-retotal.test.ts`.
 *
 * ## Two different findFirst calls
 *
 * Since `serviceActions` moved into `withTenant`, its ownership check runs on
 * `tx` rather than on the module client. That check and the re-total's own read
 * are both `tx.serviceRecord.findFirst`, so one mock now answers both — and
 * answering null to the ownership check turns every update into "Service
 * record not found".
 *
 * They are distinguishable by what they select: the re-total asks for exactly
 * `discountType`, `discountValue`, `taxRate` and `taxInclusive`, while the
 * ownership check reads the record and its relations. So this discriminates on
 * the argument rather than on call order — order would work today and break the
 * moment either function grew a second read.
 */
import { vi } from 'vitest'

type PartialTx = Record<string, any>

/** True for `retotalServiceRecord`'s own narrow read. */
function isRetotalRead(args: unknown): boolean {
  const select = (args as { select?: Record<string, unknown> })?.select
  return Boolean(select && 'discountType' in select && 'taxInclusive' in select)
}

export function withRetotalStubs<T extends PartialTx>(
  tx: T,
  /**
   * What the ownership check should find. Omitted means null, which is what
   * every caller wanted before that check moved inside the transaction — and
   * is still right for tests asserting the not-found path.
   */
  ownershipRecord: unknown = null
): T & PartialTx {
  const supplied = tx.serviceRecord ?? {}

  return {
    // `withTenant` declares the organisation to Postgres before handing the
    // transaction over, so every stand-in for one needs this. Supplied here
    // rather than in each test: a mocked tx without it fails with
    // "tx.$executeRaw is not a function", which reads like a Prisma problem
    // rather than a missing stub.
    $executeRaw: vi.fn().mockResolvedValue(1),
    servicePart: { findMany: vi.fn().mockResolvedValue([]) },
    serviceLabor: { findMany: vi.fn().mockResolvedValue([]) },
    invoice: {
      findUnique: vi.fn().mockResolvedValue(null),
      update: vi.fn(),
      updateMany: vi.fn(),
      // retotal creates the Invoice row when a service record has none.
      upsert: vi.fn(),
    },
    ...tx,
    serviceRecord: {
      findFirst: vi.fn(async (args: unknown) => {
        // Null for the re-total, so it returns early and adds no calls the
        // caller did not already expect.
        if (isRetotalRead(args)) return null
        return ownershipRecord
      }),
      ...supplied,
    },
  }
}

/**
 * Add what `withTenant` needs to a hand-built transaction stand-in.
 *
 * For tests that construct their own `tx` because they *do* care what happens
 * inside it — the re-total tests, mostly. They need `$executeRaw` for the
 * `set_config` that declares the organisation, and nothing else `withRetotalStubs`
 * supplies, so this adds only that.
 */
export function tenantTx<T extends PartialTx>(tx: T): T & { $executeRaw: unknown } {
  return { $executeRaw: vi.fn().mockResolvedValue(1), ...tx }
}
