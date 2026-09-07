/**
 * The tenant is declared to Postgres, and it cannot outlive the transaction.
 *
 * These assert the shape of what is sent, which is what a mocked client can
 * show. That the database then honours it is a different claim, proved against
 * a real Postgres by `npm run verify:rls`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({
  db: { $transaction: vi.fn(), $queryRaw: vi.fn() },
}))

import { db } from '@/lib/db'
import { TENANT_SETTING, currentTenant, withTenant } from '@/lib/tenant-db'

/** A transaction client that records the raw SQL it is handed. */
function fakeTx() {
  const statements: Array<{ strings: readonly string[]; values: unknown[] }> = []
  const tx = {
    $executeRaw: vi.fn((strings: readonly string[], ...values: unknown[]) => {
      statements.push({ strings, values })
      return Promise.resolve(1)
    }),
    $queryRaw: vi.fn((strings: readonly string[], ...values: unknown[]) => {
      statements.push({ strings, values })
      return Promise.resolve([{ tenant: 'org-1' }])
    }),
  }
  return { tx, statements }
}

/**
 * Make `$transaction` hand our fake client to the callback.
 *
 * Cast in one place rather than at five call sites: Prisma's overloads cover
 * both the array and the callback form, and a mock cannot satisfy both.
 */
function runTransactionWith(tx: unknown) {
  vi.mocked(db.$transaction).mockImplementation(((fn: (t: unknown) => Promise<unknown>) =>
    fn(tx)) as never)
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('withTenant', () => {
  it('declares the tenant before running the work', async () => {
    const { tx, statements } = fakeTx()
    let sawStatementsBeforeWork = 0
    runTransactionWith(tx)

    await withTenant('org-1', async () => {
      sawStatementsBeforeWork = statements.length
      return 'done'
    })

    expect(sawStatementsBeforeWork, 'the work ran before the tenant was set').toBe(1)
    expect(statements[0].strings.join('?')).toContain('set_config')
  })

  it('passes the organisation as a parameter, not as SQL', async () => {
    // SET LOCAL takes a literal, so using it means interpolating the id into
    // the statement. set_config takes a bind parameter, so a hostile id is a
    // value rather than syntax.
    const { tx, statements } = fakeTx()
    runTransactionWith(tx)

    await withTenant("org'; DROP TABLE customers; --", async () => null)

    const [setting] = statements
    expect(setting.values, 'the id must travel as a parameter').toEqual([
      TENANT_SETTING,
      "org'; DROP TABLE customers; --",
    ])
    expect(setting.strings.join(''), 'no part of the id may appear in the SQL').not.toContain(
      'DROP TABLE'
    )
  })

  it('sets it transaction-locally, not for the session', async () => {
    // The third argument to set_config is is_local. False would leave the value
    // on the pooled connection for whoever borrows it next -- a cross-tenant
    // read with no incorrect line of code anywhere.
    const { tx, statements } = fakeTx()
    runTransactionWith(tx)

    await withTenant('org-1', async () => null)

    expect(statements[0].values).toHaveLength(2)
    expect(statements[0].strings.join('?'), 'is_local must be true').toContain('true')
  })

  it('runs the work inside a transaction', async () => {
    const { tx } = fakeTx()
    runTransactionWith(tx)

    await withTenant('org-1', async () => null)

    expect(db.$transaction).toHaveBeenCalledOnce()
  })

  it('refuses an empty tenant', async () => {
    // Under RLS an unscoped transaction sees nothing, which surfaces as an
    // empty page rather than an error. Failing here names the cause.
    await expect(withTenant('', async () => null)).rejects.toThrow(/requires an organizationId/)
    expect(db.$transaction, 'no transaction should have been opened').not.toHaveBeenCalled()
  })

  it('returns what the work returned', async () => {
    const { tx } = fakeTx()
    runTransactionWith(tx)

    await expect(withTenant('org-1', async () => ({ jobs: 3 }))).resolves.toEqual({ jobs: 3 })
  })

  it('lets a failure out rather than swallowing it', async () => {
    // The transaction has to roll back, and the caller has to know.
    vi.mocked(db.$transaction).mockRejectedValue(new Error('deadlock detected'))

    await expect(withTenant('org-1', async () => null)).rejects.toThrow('deadlock detected')
  })
})

describe('currentTenant', () => {
  it('asks Postgres what it currently believes', async () => {
    const { tx, statements } = fakeTx()

    await expect(currentTenant(tx as never)).resolves.toBe('org-1')
    expect(statements[0].values).toEqual([TENANT_SETTING])
    expect(statements[0].strings.join('?')).toContain('current_setting')
  })
})

describe('withTenant, nested', () => {
  it('reuses the enclosing transaction rather than opening a second', async () => {
    // The property the whole adoption plan rests on. Without it, converting an
    // action means threading `tx` through every helper it calls, and every
    // helper those call.
    const { tx, statements } = fakeTx()
    runTransactionWith(tx)

    let innerTx: unknown
    await withTenant('org-1', async () => {
      await withTenant('org-1', async (inner) => {
        innerTx = inner
        return null
      })
      return null
    })

    expect(db.$transaction, 'a nested call opened a second transaction').toHaveBeenCalledOnce()
    expect(innerTx, 'the inner block got a different client').toBe(tx)
    // And the tenant is declared once, not once per level.
    expect(statements).toHaveLength(1)
  })

  it('refuses a nested call for a different organisation', async () => {
    // A request trying to read two workshops in one transaction. Under the
    // policy the second would silently return nothing, so this is louder than
    // the failure it replaces.
    const { tx } = fakeTx()
    runTransactionWith(tx)

    await expect(
      withTenant('org-1', async () => {
        return withTenant('org-2', async () => null)
      })
    ).rejects.toThrow(/cannot also serve org-2/)
  })

  it('does not leak the tenant to work that follows it', async () => {
    // AsyncLocalStorage, not a module variable: two requests for different
    // workshops run concurrently in one process, and a shared variable would
    // be the very leak this exists to prevent.
    const { tx } = fakeTx()
    runTransactionWith(tx)

    await withTenant('org-1', async () => null)

    let openedAgain = false
    vi.mocked(db.$transaction).mockImplementation(((fn: (t: unknown) => Promise<unknown>) => {
      openedAgain = true
      return fn(tx)
    }) as never)

    await withTenant('org-2', async () => null)
    expect(openedAgain, 'the second call reused a context that should have ended').toBe(true)
  })
})
