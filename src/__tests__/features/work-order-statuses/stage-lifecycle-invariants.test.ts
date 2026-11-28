import { describe, it, expect, vi } from 'vitest'
import {
  assertTransition,
  canTransition,
  canStageTransition,
  assertStageTransition,
  isActiveWork,
  isBlocked,
  isTerminal,
  isOpen,
} from '@/lib/work-order-status'
import {
  stageOf,
  isStatusClockRunning,
  statusColumns,
} from '@/features/work-order-statuses/Lib/stages'
import { retotalServiceRecord } from '@/features/vehicles/Lib/retotalServiceRecord'

describe('ADR-039 Stage Lifecycle and Transition Invariants', () => {
  describe('Pending -> Completed Prohibition', () => {
    it('strictly forbids pending -> completed transition at base level', () => {
      expect(canTransition('pending', 'completed')).toBe(false)
      expect(() => assertTransition('pending', 'completed')).toThrow(/cannot move to "completed"/)
    })

    it('strictly forbids custom status under pending from moving to completed stage', () => {
      const allowed = canStageTransition(
        { status: 'pending', stage: 'pending' },
        { status: 'completed', stage: 'completed' }
      )
      expect(allowed).toBe(false)
      expect(() =>
        assertStageTransition(
          { status: 'pending', stage: 'pending' },
          { status: 'completed', stage: 'completed' }
        )
      ).toThrow()
    })

    it('allows pending -> in-progress and pending -> cancelled', () => {
      expect(canTransition('pending', 'in-progress')).toBe(true)
      expect(canTransition('pending', 'cancelled')).toBe(true)
      expect(() => assertTransition('pending', 'in-progress')).not.toThrow()
      expect(() => assertTransition('pending', 'cancelled')).not.toThrow()
    })
  })

  describe('In-Progress Stage Transitions', () => {
    it('permits moving from in-progress to holds, completed, or cancelled', () => {
      const targets = ['paused', 'waiting-parts', 'waiting-approval', 'completed', 'cancelled']
      for (const target of targets) {
        expect(canTransition('in-progress', target)).toBe(true)
        expect(() => assertTransition('in-progress', target)).not.toThrow()
      }
    })

    it('permits finishing from any hold state', () => {
      expect(canTransition('paused', 'completed')).toBe(true)
      expect(canTransition('waiting-parts', 'completed')).toBe(true)
      expect(canTransition('waiting-approval', 'completed')).toBe(true)
    })
  })

  describe('Cancelled Invariants (Terminal, Non-Billable, Zero Deletions)', () => {
    it('identifies cancelled as terminal and not open', () => {
      expect(isTerminal('cancelled')).toBe(true)
      expect(isOpen('cancelled')).toBe(false)
    })

    it('permits reopening cancelled jobs only to pending', () => {
      expect(canTransition('cancelled', 'pending')).toBe(true)
      expect(() => assertTransition('cancelled', 'pending')).not.toThrow()
      expect(canTransition('cancelled', 'in-progress')).toBe(false)
      expect(canTransition('cancelled', 'completed')).toBe(false)
    })
  })

  describe('Reopen Paths & Invoicing Invariants', () => {
    it('permits completed jobs to reopen to pending or in-progress', () => {
      expect(canTransition('completed', 'pending')).toBe(true)
      expect(canTransition('completed', 'in-progress')).toBe(true)
      expect(canTransition('completed', 'cancelled')).toBe(false)
    })

    it('re-completion upserts existing invoice row without creating duplicates', async () => {
      const mockUpsert = vi.fn().mockResolvedValue({ id: 'inv-1', invoiceNumber: 'INV-1001' })
      const mockTx = {
        serviceRecord: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'sr-1',
            organizationId: 'org-1',
            customerId: 'cust-1',
            invoiceNumber: 'INV-1001',
            taxRate: 10,
            taxInclusive: true,
            discountType: null,
            discountValue: 0,
            manuallyPaid: false,
            partItems: [],
            laborItems: [],
          }),
          update: vi.fn().mockResolvedValue({ id: 'sr-1' }),
        },
        servicePart: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        serviceLabor: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        invoice: {
          upsert: mockUpsert,
        },
      }

      await retotalServiceRecord('sr-1', 'org-1', mockTx as never)

      expect(mockUpsert).toHaveBeenCalledTimes(1)
      const callArg = mockUpsert.mock.calls[0][0]
      expect(callArg.where).toEqual({ serviceRecordId: 'sr-1' })
      expect(callArg.update).toBeDefined()
      expect(callArg.create).toBeDefined()
      expect(callArg.create.serviceRecordId).toBe('sr-1')
    })
  })

  describe('Labor Clock Accrual Semantics', () => {
    it('accrues labor only during active in-progress work', () => {
      expect(isActiveWork('in-progress')).toBe(true)
      expect(isActiveWork('pending')).toBe(false)
      expect(isActiveWork('paused')).toBe(false)
      expect(isActiveWork('waiting-parts')).toBe(false)
      expect(isActiveWork('waiting-approval')).toBe(false)
      expect(isActiveWork('completed')).toBe(false)
      expect(isActiveWork('cancelled')).toBe(false)
    })

    it('identifies blocked hold states correctly', () => {
      expect(isBlocked('waiting-parts')).toBe(true)
      expect(isBlocked('waiting-approval')).toBe(true)
      expect(isBlocked('in-progress')).toBe(false)
      expect(isBlocked('paused')).toBe(false)
    })

    it('defaults custom statuses under in-progress to blocked (clock paused)', () => {
      // Default: clock not running
      expect(isStatusClockRunning('in-progress', { stage: 'in-progress' })).toBe(false)
      expect(isStatusClockRunning('in-progress', { stage: 'in-progress', activeWork: false })).toBe(
        false
      )
      // Explicit activeWork: true
      expect(isStatusClockRunning('in-progress', { stage: 'in-progress', activeWork: true })).toBe(
        true
      )
    })

    it('never accrues clock for custom statuses under pending or completed', () => {
      expect(isStatusClockRunning('pending', { stage: 'pending', activeWork: true })).toBe(false)
      expect(isStatusClockRunning('completed', { stage: 'completed', activeWork: true })).toBe(
        false
      )
    })
  })

  describe('Mapping and Stage Resolution', () => {
    it('maps all 7 statuses to their correct stages', () => {
      expect(stageOf('pending')).toBe('pending')
      expect(stageOf('in-progress')).toBe('in-progress')
      expect(stageOf('paused')).toBe('in-progress')
      expect(stageOf('waiting-parts')).toBe('in-progress')
      expect(stageOf('waiting-approval')).toBe('in-progress')
      expect(stageOf('completed')).toBe('completed')
      expect(stageOf('cancelled')).toBe('completed')
    })

    it('falls back safely to pending for unknown status strings', () => {
      expect(stageOf('unknown_legacy_import')).toBe('pending')
      expect(stageOf('')).toBe('pending')
    })

    it('clears mismatched custom status when moving between stages', () => {
      const now = new Date('2026-11-22T10:00:00Z')
      const updated = statusColumns('completed', { id: 'custom-ready' }, now)
      expect(updated.status).toBe('completed')
      expect(updated.customStatusId).toBe('custom-ready')
      expect(updated.customStatusSince).toEqual(now)

      const cleared = statusColumns('in-progress', null)
      expect(cleared.customStatusId).toBeNull()
      expect(cleared.customStatusSince).toBeNull()
    })
  })
})
