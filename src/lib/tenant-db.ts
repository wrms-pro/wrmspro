/**
 * Run database work with the tenant declared to Postgres.
 *
 * Row-level security policies compare `organizationId` against
 * `current_setting('app.current_organization')`. Something has to set that, and
 * Prisma does not do it for you. This is that something.
 *
 * ## Why every query has to be in a transaction
 *
 * The setting is scoped to a transaction, not to a session. That is not a
 * stylistic preference — it is the only safe choice under a connection pool.
 * A session-scoped setting stays on the connection after the request that set
 * it returns it to the pool, so the next request to borrow that connection
 * inherits the previous tenant's value. Under load that is a cross-tenant read
 * that no code review would find, because no line of code is wrong.
 *
 * Transaction-scoped, the value cannot outlive the work it was set for.
 *
 * ## Why set_config and not SET LOCAL
 *
 * `SET LOCAL` takes a literal, not a bind parameter, so setting it means
 * interpolating the organisation id into SQL. `set_config(name, value, true)`
 * is the function form of the same statement and takes the value as a
 * parameter, so a hostile organisation id is a value rather than syntax.
 *
 * The ids are cuids from our own database today, so this is defence in depth
 * rather than a live hole. It costs nothing and it removes the need for anyone
 * to reason about where the id came from.
 *
 * ## What this does not do
 *
 * It does not enforce anything on its own. RLS is inert until the application
 * connects as a role that is neither superuser nor table owner — see
 * `prisma/manual/row-level-security.sql`, and `npm run verify:rls` for the
 * proof. Until then this sets a value nothing reads, which is harmless and is
 * the point: the plumbing can land, and be adopted, before the switch is
 * thrown.
 */
import type { Prisma } from '@/generated/prisma/client'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'tenant-db' })

/** The Postgres setting the policies read. Must match the policy file. */
export const TENANT_SETTING = 'app.current_organization'

/**
 * A transaction with the tenant declared, for the duration of that transaction.
 *
 * ```ts
 * const jobs = await withTenant(organizationId, (tx) =>
 *   tx.serviceRecord.findMany({ where: { status: 'in-progress' } })
 * )
 * ```
 *
 * The `where` still carries `organizationId` at every existing call site and
 * should keep doing so. This is a second lock on the same door: the filter is
 * what makes a query correct, and the policy is what makes a missing filter
 * harmless rather than a breach.
 *
 * @throws if `organizationId` is empty — an unscoped transaction under RLS
 *   sees nothing, which surfaces as an empty page rather than an error, and
 *   that is a bad way to find out.
 */
export async function withTenant<T>(
  organizationId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { timeout?: number; maxWait?: number }
): Promise<T> {
  if (!organizationId) {
    throw new Error('withTenant requires an organizationId; an empty tenant sees no rows')
  }

  return db.$transaction(
    async (tx) => {
      // Parameterised on purpose -- see the note above. `true` is the is_local
      // flag: this is SET LOCAL, gone when the transaction ends.
      await tx.$executeRaw`SELECT set_config(${TENANT_SETTING}, ${organizationId}, true)`
      return work(tx)
    },
    { timeout: options?.timeout ?? 15_000, maxWait: options?.maxWait ?? 5_000 }
  )
}

/**
 * Read the tenant Postgres currently believes it is serving.
 *
 * Only useful inside a `withTenant` block; anywhere else it reports the empty
 * string, because the setting is transaction-scoped and there is no
 * transaction. Exists for tests and for diagnosing a page that is unexpectedly
 * empty, which is what a missing tenant looks like once RLS is enforced.
 */
export async function currentTenant(tx: Prisma.TransactionClient): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ tenant: string }>>`
    SELECT current_setting(${TENANT_SETTING}, true) AS tenant`
  return rows[0]?.tenant ?? ''
}

/**
 * Warn once per process if the connection can bypass row-level security.
 *
 * A superuser or table-owner connection makes every policy inert, and nothing
 * about the running application looks different — the queries return the same
 * rows they always did. That is the failure this project is most likely to
 * ship: the SQL applied, the policies visible in `\d+`, and no protection at
 * all.
 *
 * Advisory. It does not refuse to start, because the application connects as
 * exactly such a role today and refusing would take the product down.
 */
let bypassChecked = false
export async function warnIfConnectionBypassesRls(): Promise<void> {
  if (bypassChecked) return
  bypassChecked = true

  try {
    const rows = await db.$queryRaw<Array<{ is_superuser: boolean; policies: bigint }>>`
      SELECT rolsuper AS is_superuser,
             (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') AS policies
        FROM pg_roles WHERE rolname = current_user`
    const row = rows[0]
    if (!row) return

    if (row.is_superuser && Number(row.policies) > 0) {
      log.warn(
        'Row-level security policies exist but this connection bypasses them',
        {
          role: 'superuser',
          policies: Number(row.policies),
          remedy: 'point DATABASE_URL at a role that is neither superuser nor table owner',
        }
      )
    }
  } catch (error) {
    // Diagnostics must never be the reason a request fails.
    log.debug('Could not determine whether this connection bypasses RLS', { err: error })
  }
}
