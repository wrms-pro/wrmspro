/**
 * Fill in the models `retotalServiceRecord` reads, for tests that mock `$transaction`.
 *
 * `createServiceRecord` and `updateServiceRecord` now re-total from the stored
 * lines before their transaction closes, because `serviceSchema` accepts
 * subtotal/taxAmount/discountAmount/totalAmount from the browser and those
 * paths previously stored them as given.
 *
 * Tests written before that pass a `tx` containing only the model they assert
 * on. Rather than teaching each of them about totalling -- which is not what
 * they are testing -- this supplies the three models the helper touches, with
 * `findFirst` answering null so the re-total is a no-op and every existing
 * assertion still holds.
 *
 * A test that *does* care about the totals should build its own `tx`; see
 * `service-record-retotal.test.ts`.
 */
import { vi } from 'vitest'

type PartialTx = Record<string, any>

export function withRetotalStubs<T extends PartialTx>(tx: T): T & PartialTx {
  return {
    servicePart: { findMany: vi.fn().mockResolvedValue([]) },
    serviceLabor: { findMany: vi.fn().mockResolvedValue([]) },
    invoice: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn(), updateMany: vi.fn() },
    ...tx,
    serviceRecord: {
      // Null means "not found in this organisation", and retotalServiceRecord
      // returns early -- so it adds no calls the caller did not already expect.
      findFirst: vi.fn().mockResolvedValue(null),
      ...(tx.serviceRecord ?? {}),
    },
  }
}
