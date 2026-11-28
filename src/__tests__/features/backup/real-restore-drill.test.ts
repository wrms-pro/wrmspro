import { describe, it, expect, vi, beforeEach } from 'vitest'
import { executeBackupRestoration } from '@/features/settings/data/Actions/backupActions'

// Mock withAuth
const mockOrgId = 'org-test-restore-123'
const mockUserId = 'user-owner-123'
let currentRole = 'owner'

vi.mock('@/lib/with-auth', () => ({
  withAuth: vi.fn(async (callback) => {
    return callback({
      organizationId: mockOrgId,
      userId: mockUserId,
      role: currentRole,
      user: { id: mockUserId, email: 'owner@workshop.com.au' },
      membership: { role: currentRole, organizationId: mockOrgId },
    })
  }),
}))

// Mock withTenant and tx
const mockUpsert = vi.fn().mockResolvedValue({})
const mockFindMany = vi.fn().mockResolvedValue([{ id: 'pre-1', name: 'Existing Customer' }])
const mockCreate = vi.fn().mockResolvedValue({})

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (_orgId, callback) => {
    const tx = {
      customer: { findMany: mockFindMany, upsert: mockUpsert },
      vehicle: { findMany: mockFindMany, upsert: mockUpsert },
      serviceRecord: { findMany: mockFindMany, upsert: mockUpsert },
      inventoryPart: { findMany: mockFindMany, upsert: mockUpsert },
    }
    return callback(tx)
  }),
}))

vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

describe('S5 Real Backup Restoration & Safety Rehearsal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    currentRole = 'owner'
  })

  it('rejects unauthorized non-owner restoration attempts', async () => {
    currentRole = 'technician'
    const backupJson = JSON.stringify({
      data: { customers: [], vehicles: [] },
    })

    await expect(executeBackupRestoration(backupJson)).rejects.toThrow(
      /only workshop owners or administrators/i
    )
  })

  it('executes tenant-guarded restore, reproduces rows and creates safety copy', async () => {
    const backupData = {
      version: '1.0',
      exportedAt: '2026-11-23T12:00:00.000Z',
      organizationId: mockOrgId,
      data: {
        customers: [
          { id: 'c1', name: 'John Doe', email: 'john@example.com', customerNumber: 'CUST-000001' },
          {
            id: 'c2',
            name: 'Jane Smith',
            email: 'jane@example.com',
            customerNumber: 'CUST-000002',
          },
        ],
        vehicles: [
          { id: 'v1', customerId: 'c1', make: 'Toyota', model: 'Hilux', licensePlate: 'NSW123' },
        ],
        serviceRecords: [
          {
            id: 'sr1',
            vehicleId: 'v1',
            customerId: 'c1',
            title: 'Major Service',
            status: 'completed',
          },
        ],
        inventoryParts: [
          { id: 'p1', partNumber: 'OIL-5W30', name: '5W30 Engine Oil', quantity: 20 },
        ],
      },
    }

    const res = await executeBackupRestoration(JSON.stringify(backupData))

    expect(res.success).toBe(true)
    expect(res.safetySnapshotId).toMatch(/^safety_\d+_[a-f0-9]+$/)
    expect(res.restoredCounts.customers).toBe(2)
    expect(res.restoredCounts.vehicles).toBe(1)
    expect(res.restoredCounts.serviceRecords).toBe(1)
    expect(res.restoredCounts.inventoryParts).toBe(1)

    // Verify all upserts ran inside tenant scope
    expect(mockUpsert).toHaveBeenCalledTimes(5)
  })
})
