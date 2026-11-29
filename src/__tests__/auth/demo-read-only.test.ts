import { describe, expect, it, vi, beforeEach } from 'vitest'
import { withAuth } from '@/lib/with-auth'

const DEMO_ORG_ID = 'cmmh0vczm0000oiyan37vuyqf'
const REAL_CUSTOMER_ORG_ID = 'cmm_customer_real_99999'

let mockSession = { user: { id: 'user-1' } }
let mockMembership: { organizationId: string; role: string; customRole?: { isAdmin?: boolean } } = {
  organizationId: DEMO_ORG_ID,
  role: 'owner',
}

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(async () => mockSession),
  getCachedMembership: vi.fn(async () => mockMembership),
}))

vi.mock('@/lib/cached-user', () => ({
  getCachedUserFlags: vi.fn(async () => ({ isSuperAdmin: false })),
}))

vi.mock('@/lib/client-ip', () => ({
  CLIENT_IP_HEADER: 'x-client-ip',
}))

vi.mock('@/lib/request-context', () => ({
  requestLogger: vi.fn(async () => ({
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  })),
}))

vi.mock('@/lib/audit', () => ({
  logAuditAfterResponse: vi.fn(),
}))

vi.mock('@/lib/features', () => ({
  requireActiveSubscription: vi.fn(async () => undefined),
}))

describe('Layer 1: Server Action Mutation Blocker for Live Demo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSession = { user: { id: 'demo-user-1' } }
    mockMembership = { organizationId: DEMO_ORG_ID, role: 'owner' }
  })

  it('blocks mutation actions on the demo tenant with DEMO_READ_ONLY error', async () => {
    // Action name createCustomer
    async function createCustomer() {
      return withAuth(async () => {
        return { id: 'cust-1', name: 'John Doe' }
      })
    }

    const res = await createCustomer()
    expect(res.success).toBe(false)
    expect(res.code).toBe('DEMO_READ_ONLY')
    expect(res.error).toBe(
      'The live demo is read-only. Start your 14-day free trial on wrmspro.com.au to create and edit data.'
    )
  })

  it('blocks delete and update mutations on the demo tenant', async () => {
    async function updateInvoice() {
      return withAuth(async () => {
        return { updated: true }
      })
    }

    async function deleteVehicle() {
      return withAuth(async () => {
        return { deleted: true }
      })
    }

    const resUpdate = await updateInvoice()
    expect(resUpdate.success).toBe(false)
    expect(resUpdate.code).toBe('DEMO_READ_ONLY')

    const resDelete = await deleteVehicle()
    expect(resDelete.success).toBe(false)
    expect(resDelete.code).toBe('DEMO_READ_ONLY')
  })

  it('allows get* read operations to execute normally on the demo tenant', async () => {
    async function getCustomer() {
      return withAuth(async () => {
        return { id: 'cust-1', name: 'Existing Customer' }
      })
    }

    const res = await getCustomer()
    expect(res.success).toBe(true)
    expect(res.data).toEqual({ id: 'cust-1', name: 'Existing Customer' })
  })

  it('allows list*, fetch*, and search* read operations on the demo tenant', async () => {
    async function listWorkOrders() {
      return withAuth(async () => [{ id: 'wo-1' }])
    }
    async function fetchInventory() {
      return withAuth(async () => [{ id: 'part-1' }])
    }
    async function searchVehicles() {
      return withAuth(async () => [{ id: 'veh-1' }])
    }

    const resList = await listWorkOrders()
    expect(resList.success).toBe(true)
    expect(resList.data).toEqual([{ id: 'wo-1' }])

    const resFetch = await fetchInventory()
    expect(resFetch.success).toBe(true)

    const resSearch = await searchVehicles()
    expect(resSearch.success).toBe(true)
  })

  it('allows explicitly marked readOnly actions on the demo tenant', async () => {
    async function customDiagnosticCheck() {
      return withAuth(async () => ({ status: 'healthy' }), { readOnly: true })
    }

    const res = await customDiagnosticCheck()
    expect(res.success).toBe(true)
    expect(res.data).toEqual({ status: 'healthy' })
  })

  it('allows real customer and trial tenants to execute mutations with ZERO impact', async () => {
    // Switch active organization to a real customer / trial tenant
    mockMembership = { organizationId: REAL_CUSTOMER_ORG_ID, role: 'owner' }

    async function createCustomer() {
      return withAuth(async () => {
        return { id: 'cust-new', name: 'Real Customer' }
      })
    }

    const res = await createCustomer()
    expect(res.success).toBe(true)
    expect(res.data).toEqual({ id: 'cust-new', name: 'Real Customer' })
  })
})
