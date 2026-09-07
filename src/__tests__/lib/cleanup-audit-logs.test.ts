/**
 * Audit log retention, in two passes.
 *
 * The sweep used to be one `deleteMany` filtered on age alone. Under the
 * policies that deletes nothing at all — a statement with no tenant declared
 * matches no rows — and `deleteMany` reports `count: 0` rather than failing,
 * so the job would have gone on logging success while the table grew forever.
 *
 * So it visits each workshop with its tenant declared, and then makes a second
 * pass under the platform scope for the rows that belong to no workshop. The
 * second pass is the one worth a test: forgetting it costs nothing visible.
 * Nothing errors, the log line still says the cleanup completed, and the
 * failed logins and super-admin actions simply accumulate.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/logger', () => ({
  logger: {
    child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
    organization: { findMany: vi.fn() },
    auditLog: { deleteMany: vi.fn() },
  },
}))

import { db } from '@/lib/db'
import { PLATFORM_SETTING, TENANT_SETTING } from '@/lib/tenant-db'
import { pruneAuditLogs } from '@/lib/cron/cleanup-audit-logs'

const ORG_A = 'org-a'
const ORG_B = 'org-b'
const NOW = new Date('2026-09-05T03:00:00Z')

let settings: { name: string; value: string }[] = []

beforeEach(() => {
  vi.resetAllMocks()
  settings = []

  vi.mocked(db.$executeRaw).mockImplementation((async (_s: unknown, ...values: unknown[]) => {
    settings.push({ name: String(values[0]), value: String(values[1]) })
    return 1
  }) as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(db.organization.findMany).mockResolvedValue([{ id: ORG_A }, { id: ORG_B }] as never)
  vi.mocked(db.auditLog.deleteMany).mockResolvedValue({ count: 2 } as never)
})

afterEach(() => {
  delete process.env.AUDIT_LOG_RETENTION_DAYS
})

describe('pruneAuditLogs', () => {
  it('visits every workshop and then the platform, in that order', async () => {
    await pruneAuditLogs(NOW)

    expect(settings).toEqual([
      { name: TENANT_SETTING, value: ORG_A },
      { name: TENANT_SETTING, value: ORG_B },
      { name: PLATFORM_SETTING, value: 'on' },
    ])
  })

  it('counts what the platform pass deleted, not only the tenants', async () => {
    // Two organisations plus the platform pass, two rows each.
    const deleted = await pruneAuditLogs(NOW)

    expect(deleted).toBe(6)
    expect(vi.mocked(db.auditLog.deleteMany)).toHaveBeenCalledTimes(3)
  })

  it('deletes only the tenant-less rows in the platform pass', async () => {
    await pruneAuditLogs(NOW)

    expect(vi.mocked(db.auditLog.deleteMany)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: null }),
      })
    )
  })

  it("scopes each workshop's delete by that workshop", async () => {
    await pruneAuditLogs(NOW)

    for (const org of [ORG_A, ORG_B]) {
      expect(vi.mocked(db.auditLog.deleteMany)).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ organizationId: org }),
        })
      )
    }
  })

  it('defaults to a year, and honours the override', async () => {
    await pruneAuditLogs(NOW)
    const [firstCall] = vi.mocked(db.auditLog.deleteMany).mock.calls
    const defaultCutoff = (firstCall[0] as { where: { timestamp: { lt: Date } } }).where.timestamp
      .lt
    expect(defaultCutoff).toEqual(new Date('2025-09-05T03:00:00Z'))

    vi.mocked(db.auditLog.deleteMany).mockClear()
    process.env.AUDIT_LOG_RETENTION_DAYS = '30'
    await pruneAuditLogs(NOW)
    const [overriddenCall] = vi.mocked(db.auditLog.deleteMany).mock.calls
    const cutoff = (overriddenCall[0] as { where: { timestamp: { lt: Date } } }).where.timestamp.lt
    expect(cutoff).toEqual(new Date('2026-08-06T03:00:00Z'))
  })

  it('ignores a nonsense retention setting rather than deleting everything', async () => {
    // `parseInt('nope')` is NaN and `parseInt('-1')` is negative. Either one
    // reaching the cutoff arithmetic would produce a date in the future, and a
    // retention sweep with a future cutoff deletes the entire audit trail.
    for (const bad of ['nope', '-1', '0']) {
      vi.mocked(db.auditLog.deleteMany).mockClear()
      process.env.AUDIT_LOG_RETENTION_DAYS = bad
      await pruneAuditLogs(NOW)
      const [call] = vi.mocked(db.auditLog.deleteMany).mock.calls
      const cutoff = (call[0] as { where: { timestamp: { lt: Date } } }).where.timestamp.lt
      expect(cutoff, `retention "${bad}" should fall back to a year`).toEqual(
        new Date('2025-09-05T03:00:00Z')
      )
    }
  })

  it('keeps sweeping after one workshop fails', async () => {
    vi.mocked(db.auditLog.deleteMany).mockImplementation((async (args: {
      where: { organizationId: string | null }
    }) => {
      if (args.where.organizationId === ORG_A) throw new Error('deadlock')
      return { count: 2 }
    }) as never)

    const deleted = await pruneAuditLogs(NOW)

    // org-b and the platform pass both still ran.
    expect(deleted).toBe(4)
    expect(settings.at(-1)).toEqual({ name: PLATFORM_SETTING, value: 'on' })
  })
})
