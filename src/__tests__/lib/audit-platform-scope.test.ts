/**
 * Audit rows that belong to no workshop.
 *
 * `audit_logs` is the only table whose `organizationId` is nullable on purpose,
 * and the NULL rows are the ones that matter most in an incident: a failed
 * login for an email matching no user, a super-admin acting on the platform,
 * an account deleting itself after its memberships are gone.
 *
 * The plain tenant policy rejects every one of them. `NULL = anything` is NULL,
 * which a `WITH CHECK` reads as "no", so the insert fails — and `logAudit`
 * catches its own failures rather than breaking the action that triggered it.
 * The result would have been an audit trail that silently stopped recording
 * exactly the events an investigation starts from, with a `log.error` line
 * nobody was reading as the only sign.
 *
 * So the policy grew a second arm, gated on `app.platform_scope`, matching
 * only `organizationId IS NULL`. These tests hold the two halves of that
 * decision in place: the right setting is declared for each kind of row, and
 * the platform scope is not something a tenant transaction can wander into.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('next/server', () => ({
  after: vi.fn((fn: () => void) => fn()),
}))

vi.mock('@/lib/logger', () => ({
  logger: {
    child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
    auditLog: { create: vi.fn(), deleteMany: vi.fn() },
    organization: { findMany: vi.fn() },
  },
}))

import { db } from '@/lib/db'
import { PLATFORM_SETTING, TENANT_SETTING, withPlatformScope, withTenant } from '@/lib/tenant-db'
import { logAudit } from '@/lib/audit'

const ORG_A = 'org-a'

/** Every `set_config(name, value, …)` the run issued, in order. */
let settings: { name: string; value: string }[] = []

beforeEach(() => {
  vi.resetAllMocks()
  settings = []

  vi.mocked(db.$executeRaw).mockImplementation((async (_strings: unknown, ...values: unknown[]) => {
    settings.push({ name: String(values[0]), value: String(values[1]) })
    return 1
  }) as never)

  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)

  vi.mocked(db.auditLog.create).mockResolvedValue({ id: 'log-1' } as never)
})

describe('withPlatformScope', () => {
  it('declares the platform setting, and not a tenant', async () => {
    await withPlatformScope(async () => 'done')

    expect(settings).toEqual([{ name: PLATFORM_SETTING, value: 'on' }])
  })

  it('refuses to open inside a transaction already serving a workshop', async () => {
    // One transaction, one scope. Nesting them would produce a transaction
    // able to read both a workshop's rows and the platform's, which is exactly
    // what neither scope is allowed to be.
    await expect(
      withTenant(ORG_A, async () => {
        return withPlatformScope(async () => 'should not get here')
      })
    ).rejects.toThrow(/cannot run inside a transaction already serving org-a/)
  })

  it('leaves the tenant scope alone when it is the outer one', async () => {
    await withTenant(ORG_A, async () => 'tenant work')

    expect(settings).toEqual([{ name: TENANT_SETTING, value: ORG_A }])
  })
})

describe('logAudit — which scope each row goes in under', () => {
  it("writes a workshop's row under that workshop's tenant", async () => {
    await logAudit(
      { userId: 'user-1', organizationId: ORG_A },
      { action: 'invoice.void', message: 'Voided 2026-1001' }
    )

    expect(settings).toEqual([{ name: TENANT_SETTING, value: ORG_A }])
    expect(vi.mocked(db.auditLog.create)).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ organizationId: ORG_A, action: 'invoice.void' }),
      })
    )
  })

  it('writes a tenant-less row under the platform scope, with a NULL organisation', async () => {
    // `with-super-admin.ts` and `deleteAccount.ts` both pass an empty string
    // deliberately, and a failed login for an unknown email has nothing else
    // to pass.
    await logAudit(
      { userId: '', organizationId: '' },
      { action: 'auth.loginFailed', message: 'Failed login attempt for nobody@example.test' }
    )

    expect(settings).toEqual([{ name: PLATFORM_SETTING, value: 'on' }])
    expect(vi.mocked(db.auditLog.create)).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: null,
          userId: null,
          action: 'auth.loginFailed',
        }),
      })
    )
  })

  it('still refuses to fail the action it is recording', async () => {
    vi.mocked(db.auditLog.create).mockRejectedValue(new Error('policy violation'))

    await expect(
      logAudit({ userId: '', organizationId: '' }, { action: 'account.delete' })
    ).resolves.toBeUndefined()
  })
})
