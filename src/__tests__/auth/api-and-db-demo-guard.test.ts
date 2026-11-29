import { describe, expect, it, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { assertDemoReadOnlyAllowed, DEMO_ORG_ID } from '@/lib/api-demo-guard'

const REAL_CUSTOMER_ORG_ID = 'cmm_customer_real_99999'

let mockSession: { user?: { id: string } } | null = { user: { id: 'demo-user-1' } }
let mockMembership: { organizationId: string; role: string } | null = {
  organizationId: DEMO_ORG_ID,
  role: 'owner',
}
let shouldThrowMembership = false

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(async () => mockSession),
  getCachedMembership: vi.fn(async () => {
    if (shouldThrowMembership) throw new Error('DB connection failed')
    return mockMembership
  }),
}))

vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    child: vi.fn(() => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() })),
  },
}))

const mockExecuteRaw = vi.fn(async () => 1)
const mockTransaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
  return fn({ $executeRaw: mockExecuteRaw })
})

vi.mock('@/lib/db', () => ({
  db: {
    $transaction: mockTransaction,
  },
}))

describe('Layer 2: API Route Demo Guard (assertDemoReadOnlyAllowed)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSession = { user: { id: 'demo-user-1' } }
    mockMembership = { organizationId: DEMO_ORG_ID, role: 'owner' }
    shouldThrowMembership = false
  })

  it('returns HTTP 403 DEMO_READ_ONLY when called with demo organizationId', async () => {
    const res = await assertDemoReadOnlyAllowed(DEMO_ORG_ID)
    expect(res).not.toBeNull()
    expect(res?.status).toBe(403)
    const body = await res?.json()
    expect(body).toEqual({
      error: 'DEMO_READ_ONLY',
      message: 'This is a live demo. Sign up for a free trial to save changes.',
    })
  })

  it('returns HTTP 403 DEMO_READ_ONLY when resolving session for demo tenant', async () => {
    const req = new NextRequest('https://www.wrmspro.com.au/api/protected/upload/logo', {
      method: 'POST',
    })
    const res = await assertDemoReadOnlyAllowed(req)
    expect(res).not.toBeNull()
    expect(res?.status).toBe(403)
    const body = await res?.json()
    expect(body.error).toBe('DEMO_READ_ONLY')
  })

  it('returns null (allows request) for real paying customers and trial accounts', async () => {
    mockMembership = { organizationId: REAL_CUSTOMER_ORG_ID, role: 'owner' }
    const resByOrg = await assertDemoReadOnlyAllowed(REAL_CUSTOMER_ORG_ID)
    expect(resByOrg).toBeNull()

    const req = new NextRequest('https://www.wrmspro.com.au/api/protected/upload/logo', {
      method: 'POST',
    })
    const resByReq = await assertDemoReadOnlyAllowed(req)
    expect(resByReq).toBeNull()
  })

  it('returns null for unauthenticated requests so auth middleware handles 401', async () => {
    mockSession = null
    const res = await assertDemoReadOnlyAllowed()
    expect(res).toBeNull()
  })

  it('fails closed (returns HTTP 403) if verification throws an error', async () => {
    shouldThrowMembership = true
    const res = await assertDemoReadOnlyAllowed()
    expect(res).not.toBeNull()
    expect(res?.status).toBe(403)
  })
})

describe('Layer 3: Database-Level Read-Only Guard in withTenant()', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sets transaction_read_only = on for the demo tenant', async () => {
    const { withTenant } = await import('@/lib/tenant-db')
    await withTenant(DEMO_ORG_ID, async () => 'ok')

    expect(mockExecuteRaw).toHaveBeenCalledTimes(2)
    const secondCallStrings = mockExecuteRaw.mock.calls[1]?.[0] as TemplateStringsArray
    expect(secondCallStrings.join('')).toContain("set_config('transaction_read_only', 'on', true)")
  })

  it('does NOT set transaction_read_only for real customer or trial tenants', async () => {
    const { withTenant } = await import('@/lib/tenant-db')
    await withTenant(REAL_CUSTOMER_ORG_ID, async () => 'ok')

    expect(mockExecuteRaw).toHaveBeenCalledTimes(1)
  })

  it('allows writes for demo tenant when allowDemoWrite is explicitly true', async () => {
    const { withTenant } = await import('@/lib/tenant-db')
    await withTenant(DEMO_ORG_ID, async () => 'ok', { allowDemoWrite: true })

    expect(mockExecuteRaw).toHaveBeenCalledTimes(1)
  })
})
