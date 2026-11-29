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
import { AsyncLocalStorage } from 'node:async_hooks'
import type { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'tenant-db' })

/** The Postgres setting the policies read. Must match the policy file. */
export const TENANT_SETTING = 'app.current_organization'

const DEMO_ORG_ID = 'cmmh0vczm0000oiyan37vuyqf'

/**
 * The transaction currently declared for a tenant, if any.
 *
 * `AsyncLocalStorage` rather than a module variable: server actions run
 * concurrently on one process, and a module variable would be shared between
 * two requests serving different workshops. That is the same cross-tenant leak
 * this whole mechanism exists to prevent, arrived at from the other direction.
 */
const current = new AsyncLocalStorage<{
  organizationId: string
  tx: Prisma.TransactionClient
  /**
   * Cleared when the transaction commits or rolls back. AsyncLocalStorage
   * follows the async context, and Next's `after()` runs its callbacks in the
   * context that scheduled them -- so an audit write scheduled from inside a
   * transaction would otherwise arrive here after that transaction had
   * finished, find the store still set, and try to reuse a closed
   * transaction. A closed enclosing transaction is treated as no enclosing
   * transaction at all.
   */
  open: boolean
}>()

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
 * ## Reentrant, and why that matters
 *
 * Calling this inside an enclosing `withTenant` reuses that transaction rather
 * than opening a second one. Without that, adopting it would be viral: an
 * action wraps itself, then every helper it calls needs a `tx` parameter, and
 * so does every helper *they* call. `createCustomer` alone reaches
 * `nextCustomerNumber`, `claimWhatsappMessagesForCustomer` and `getFeatures`.
 *
 * Reentrancy lets each function declare the tenant it needs without knowing
 * whether a caller already did. Nesting is free, so the conversion can proceed
 * one function at a time in any order.
 *
 * A nested call naming a *different* organisation is a bug, and a serious one:
 * it means a request is trying to read two workshops in one transaction, which
 * the policy would silently make return nothing. It throws rather than
 * guessing which tenant was meant.
 *
 * @throws if `organizationId` is empty — an unscoped transaction under RLS
 *   sees nothing, which surfaces as an empty page rather than an error, and
 *   that is a bad way to find out.
 */
export async function withTenant<T>(
  organizationId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { timeout?: number; maxWait?: number; allowDemoWrite?: boolean }
): Promise<T> {
  if (!organizationId) {
    throw new Error('withTenant requires an organizationId; an empty tenant sees no rows')
  }

  const enclosing = current.getStore()
  if (enclosing?.open) {
    if (enclosing.organizationId !== organizationId) {
      throw new Error(
        `withTenant is already inside a transaction for ${enclosing.organizationId}; ` +
          `it cannot also serve ${organizationId}. One request, one workshop.`
      )
    }
    // Same tenant, already declared to Postgres. Reuse the transaction: opening
    // a second one here would put this query on another connection, outside the
    // caller's atomicity and without the setting.
    return work(enclosing.tx)
  }

  return db.$transaction(
    async (tx) => {
      // Parameterised on purpose -- see the note above. `true` is the is_local
      // flag: this is SET LOCAL, gone when the transaction ends.
      await tx.$executeRaw`SELECT set_config(${TENANT_SETTING}, ${organizationId}, true)`
      if (organizationId === DEMO_ORG_ID && !options?.allowDemoWrite) {
        await tx.$executeRaw`SELECT set_config('transaction_read_only', 'on', true)`
      }
      const store = { organizationId, tx, open: true }
      try {
        return await current.run(store, () => work(tx))
      } finally {
        store.open = false
      }
    },
    { timeout: options?.timeout ?? 15_000, maxWait: options?.maxWait ?? 5_000 }
  )
}

/**
 * The organisation of the enclosing `withTenant`, if this code is running
 * inside one. Storage reads and deletes use it to refuse an object key that
 * names a different workshop: a file URL is a database column a client can
 * write, and the key inside it is the only thing that says whose file it is.
 */
export function currentTenantId(): string | null {
  const store = current.getStore()
  return store?.open ? store.organizationId : null
}

/** The Postgres setting that admits rows belonging to no organisation. */
export const PLATFORM_SETTING = 'app.platform_scope'

/**
 * The one value the policy accepts. Must match the policy file.
 *
 * Not `'true'` or `'1'`: `current_setting(..., true)` returns NULL when unset
 * and the empty string in a few edge cases, and a value that some coercion
 * could arrive at by accident is the wrong shape for a setting whose whole job
 * is to be off unless somebody meant it.
 */
export const PLATFORM_ON = 'on'

/**
 * Run database work on the platform's own rows — the ones with no organisation.
 *
 * ## What this is for
 *
 * `audit_logs` is the only table whose `organizationId` is nullable on purpose,
 * and its NULL rows are the ones an incident investigation starts from: a
 * failed login for an email matching no user, a super-admin acting on the
 * platform, an account deleting itself after its memberships are gone. Under
 * the plain tenant policy none of them can be written — `NULL = anything` is
 * NULL, which the `WITH CHECK` reads as "no" — and `logAudit` catches the
 * rejection rather than failing the action, so the trail would simply stop.
 *
 * The policy's second arm admits them, gated on this setting. See
 * `PLATFORM_SCOPED` in `scripts/generate-rls-policies.ts` for the reasoning.
 *
 * ## What it is not
 *
 * Not a super-admin escape, and the difference is the point. The arm this
 * enables matches only `organizationId IS NULL`, so no amount of misuse can
 * make it return a workshop's rows. Calling it in the wrong place exposes the
 * platform's own audit entries to a tenant — a real bug, and a bounded one.
 * A flag that lifted the policy outright would expose everything to everyone.
 *
 * Which is also why it does not compose with `withTenant`: a transaction is
 * either serving a workshop or serving the platform. Nesting them would
 * produce a transaction that could read both, which is exactly the thing
 * neither of them is allowed to be.
 */
export async function withPlatformScope<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { timeout?: number; maxWait?: number }
): Promise<T> {
  const enclosing = current.getStore()
  if (enclosing?.open) {
    throw new Error(
      `withPlatformScope cannot run inside a transaction already serving ` +
        `${enclosing.organizationId}. One transaction, one scope.`
    )
  }

  return db.$transaction(
    async (tx) => {
      // Both name and value as bind parameters, matching withTenant. Neither
      // is user input here, so this is symmetry rather than safety -- but a
      // helper that interpolates one of them and not the other is an invitation
      // to copy the wrong half.
      await tx.$executeRaw`SELECT set_config(${PLATFORM_SETTING}, ${PLATFORM_ON}, true)`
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
      log.warn('Row-level security policies exist but this connection bypasses them', {
        role: 'superuser',
        policies: Number(row.policies),
        remedy: 'point DATABASE_URL at a role that is neither superuser nor table owner',
      })
    }
  } catch (error) {
    // Diagnostics must never be the reason a request fails.
    log.debug('Could not determine whether this connection bypasses RLS', { err: error })
  }
}

/**
 * Run database work scoped to a specific authenticated user.
 * Sets `app.current_user_id` so policies on user-scoped tables (like organization_members)
 * can safely admit rows belonging to this user before an active organization is chosen.
 */
export async function withUserContext<T>(
  userId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { timeout?: number; maxWait?: number }
): Promise<T> {
  if (!userId) {
    throw new Error('withUserContext requires a userId')
  }

  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`
      return work(tx)
    },
    { timeout: options?.timeout ?? 15_000, maxWait: options?.maxWait ?? 5_000 }
  )
}

/**
 * Run database work scoped to a team invitation token.
 * Sets `app.invitation_token` so team_invitations can admit the exact matching invitation
 * during acceptance before organization membership exists.
 */
export async function withInvitationToken<T>(
  token: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { timeout?: number; maxWait?: number }
): Promise<T> {
  if (!token) {
    throw new Error('withInvitationToken requires a token')
  }

  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.invitation_token', ${token}, true)`
      return work(tx)
    },
    { timeout: options?.timeout ?? 15_000, maxWait: options?.maxWait ?? 5_000 }
  )
}

/**
 * Run database work scoped to a customer portal session token.
 * Sets `app.customer_session_token` so customer_sessions can admit the exact matching session
 * during cookie verification before customer organization context is established.
 */
export async function withCustomerSessionToken<T>(
  token: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { timeout?: number; maxWait?: number }
): Promise<T> {
  if (!token) {
    throw new Error('withCustomerSessionToken requires a token')
  }

  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.customer_session_token', ${token}, true)`
      return work(tx)
    },
    { timeout: options?.timeout ?? 15_000, maxWait: options?.maxWait ?? 5_000 }
  )
}
