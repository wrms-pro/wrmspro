import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  session: vi.fn(),
  membership: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  orgMemberFindMany: vi.fn(),
  widgetFindMany: vi.fn(),
  warnSpy: vi.fn(),
}))

vi.mock('@/lib/db', () => {
  const db = {
    $queryRaw: mocks.queryRaw,
    user: {
      findUnique: mocks.userFindUnique,
      update: mocks.userUpdate,
    },
    organizationMember: {
      findMany: mocks.orgMemberFindMany,
    },
    dashboardWidget: {
      findMany: mocks.widgetFindMany,
    },
    serviceRecord: {
      count: vi.fn().mockRejectedValue(
        Object.assign(new Error('column "shopFeeAmount" does not exist'), {
          name: 'PrismaClientKnownRequestError',
          code: 'P2022',
        })
      ),
      findMany: vi.fn(),
    },
    appSetting: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    inventoryPart: { count: vi.fn().mockResolvedValue(0) },
    customer: { count: vi.fn().mockResolvedValue(0) },
    $executeRaw: vi.fn().mockResolvedValue(1),
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
  }
  return { db }
})

vi.mock('@/lib/logger', () => ({
  logger: {
    child: () => ({
      warn: mocks.warnSpy,
      info: vi.fn(),
      error: vi.fn(),
    }),
  },
}))

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: () => mocks.session(),
  getCachedMembership: () => mocks.membership(),
}))

vi.mock('@/lib/cached-user', () => ({
  getCachedUserFlags: () => mocks.userFindUnique(),
}))

vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn(),
  logAuditAfterResponse: vi.fn(),
}))

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
}))

import { checkRequiredSchemaColumns } from '@/lib/db-schema-guard'
import { normalizeError } from '@/lib/errors'
import { saveDashboardLayout } from '@/features/dashboard/Actions/dashboardLayoutActions'
import { getDashboardStats } from '@/features/vehicles/Actions/dashboardActions'

describe('Mission A — Error taxonomy, migration sync guard & dashboard read/mutation behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.session.mockResolvedValue({ user: { id: 'usr-1' } })
    mocks.membership.mockResolvedValue({
      userId: 'usr-1',
      organizationId: 'org-1',
      role: 'owner',
      customRole: null,
    })
    mocks.userFindUnique.mockResolvedValue({ isSuperAdmin: false })
  })

  it('keeps WR-xxxxxx correlation code and never says "saving that" for read errors', () => {
    const readErr = normalizeError(
      { name: 'PrismaClientKnownRequestError', code: 'P2022' },
      { operation: 'read' }
    )
    expect(readErr.code).toBe('INTERNAL_ERROR')
    expect(readErr.reference).toMatch(/^WR-/)
    expect(readErr.message).toContain('Something went wrong loading that')
    expect(readErr.message).not.toContain('saving that')

    const writeErr = normalizeError(
      { name: 'PrismaClientKnownRequestError', code: 'P2022' },
      { operation: 'write' }
    )
    expect(writeErr.reference).toMatch(/^WR-/)
    expect(writeErr.message).toContain('Something went wrong saving that')
  })

  it('logs MIGRATIONS_OUT_OF_SYNC warning without crashing when required columns are missing', async () => {
    mocks.queryRaw.mockResolvedValueOnce([
      { table_name: 'blog_posts', column_name: 'slug' },
      { table_name: 'blog_posts', column_name: 'status' },
    ])

    const status = await checkRequiredSchemaColumns()
    expect(status.inSync).toBe(false)
    expect(status.missingColumns).toContain('service_records.shopFeeAmount')
    expect(status.missingColumns).toContain('service_records.lockedAt')
    expect(mocks.warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('MIGRATIONS_OUT_OF_SYNC'),
      expect.objectContaining({ code: 'MIGRATIONS_OUT_OF_SYNC' })
    )
  })

  it('getDashboardStats falls back silently to zero metrics with structured warning instead of failing reads', async () => {
    const res = await getDashboardStats()

    expect(res.success).toBe(true)
    expect(res.data).toMatchObject({
      activeJobs: 0,
      pendingJobs: 0,
      totalCustomers: 0,
      todaysServices: [],
      recentServices: [],
    })
    expect(mocks.warnSpy).toHaveBeenCalled()
  })

  it('saveDashboardLayout returns typed { ok: false, code, refId } on database mutation errors', async () => {
    mocks.orgMemberFindMany.mockResolvedValue([{ organizationId: 'org-1' }])
    mocks.widgetFindMany.mockResolvedValue([])
    mocks.userUpdate.mockRejectedValueOnce({
      name: 'PrismaClientKnownRequestError',
      code: 'P2022',
    })

    const res = await saveDashboardLayout({ version: 2, cards: {} })
    expect(res.ok).toBe(false)
    expect(res.success).toBe(false)
    expect(res.code).toBe('INTERNAL_ERROR')
    expect(res.refId).toMatch(/^WR-/)
    expect(res.error).toContain('Something went wrong saving that')
  })
})
