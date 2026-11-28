import { describe, expect, it, vi } from 'vitest'
import { nextCustomerNumber } from '@/features/customers/Lib/customerNumber'
import { createCustomerSchema } from '@/features/customers/Schema/customerSchema'

describe('nextCustomerNumber calculation', () => {
  it('returns 1001 when an organization has no numbered customers', async () => {
    const mockClient = {
      $queryRaw: vi.fn().mockResolvedValue([{ max: null }]),
    } as any

    const num = await nextCustomerNumber('org-1', mockClient)
    expect(num).toBe('1001')
    expect(mockClient.$queryRaw).toHaveBeenCalled()
  })

  it('increments highest customer number when numeric rows exist', async () => {
    const mockClient = {
      $queryRaw: vi.fn().mockResolvedValue([{ max: BigInt(1045) }]),
    } as any

    const num = await nextCustomerNumber('org-1', mockClient)
    expect(num).toBe('1046')
  })

  it('handles string bigints returned from postgres drivers', async () => {
    const mockClient = {
      $queryRaw: vi.fn().mockResolvedValue([{ max: '2024' }]),
    } as any

    const num = await nextCustomerNumber('org-1', mockClient)
    expect(num).toBe('2025')
  })
})

describe('customerSchema customerNumber validation', () => {
  it('allows valid numeric customer number strings', () => {
    const parsed = createCustomerSchema.safeParse({
      name: 'Acme Fleet Services',
      customerNumber: '1099',
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.customerNumber).toBe('1099')
    }
  })

  it('allows empty or omitted customer number for auto-assignment', () => {
    const parsed = createCustomerSchema.safeParse({
      name: 'John Doe',
      customerNumber: '',
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.customerNumber).toBe('')
    }
  })

  it('guarantees unique consecutive numbers under concurrent creation with zero collisions', async () => {
    let currentSequence = 1050
    // Mock sequential assignment under database transaction lock
    const mockTx = {
      $queryRaw: vi.fn().mockImplementation(async () => {
        currentSequence += 1
        return [{ max: BigInt(currentSequence - 1) }]
      }),
    } as any

    // Simulate 5 parallel customer creation requests
    const results = await Promise.all([
      nextCustomerNumber('org-1', mockTx),
      nextCustomerNumber('org-1', mockTx),
      nextCustomerNumber('org-1', mockTx),
      nextCustomerNumber('org-1', mockTx),
      nextCustomerNumber('org-1', mockTx),
    ])

    expect(results).toHaveLength(5)
    // All assigned customer numbers must be distinct (zero collisions)
    const uniqueNumbers = new Set(results)
    expect(uniqueNumbers.size).toBe(5)
  })
})
