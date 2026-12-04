import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))

const mockServiceFindFirst = vi.fn()
const mockServiceUpdate = vi.fn()
const mockServiceFindMany = vi.fn()
const mockServiceCount = vi.fn()
const mockQuoteFindFirst = vi.fn()
const mockQuoteUpdate = vi.fn()
const mockSnapshotCreate = vi.fn()
const mockAppSettingFindMany = vi.fn()
const mockDocDesignFindFirst = vi.fn()
const mockMemberSigFindUnique = vi.fn()

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (_orgId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      serviceRecord: {
        findFirst: mockServiceFindFirst,
        findMany: mockServiceFindMany,
        update: mockServiceUpdate,
        count: mockServiceCount,
      },
      quote: {
        findFirst: mockQuoteFindFirst,
        update: mockQuoteUpdate,
      },
      organization: {
        findUnique: vi.fn().mockResolvedValue({ name: 'Sydney Auto Care' }),
      },
      appSetting: {
        findMany: mockAppSettingFindMany,
      },
      documentDesign: {
        findFirst: mockDocDesignFindFirst,
      },
      documentDesignSnapshot: {
        create: mockSnapshotCreate,
      },
      memberSignature: {
        findUnique: mockMemberSigFindUnique,
      },
    })
  ),
  withPlatformScope: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    user: {
      findUnique: vi.fn().mockResolvedValue({ isSuperAdmin: false, emailVerified: true }),
    },
    organization: {
      findUnique: vi.fn().mockResolvedValue({ name: 'Sydney Auto Care' }),
    },
  },
}))

vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
  logAuditAfterResponse: vi.fn(),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { Money } from '@/lib/money'
import { calculateShopFee, readShopFeeConfig } from '@/features/invoices/Lib/shopFee'
import { calculateInvoiceAmounts } from '@/features/invoices/Lib/invoiceAmounts'
import { DocumentLockedError, isDocumentLocked } from '@/lib/document-lock'
import {
  assertInvoiceEditable,
  assertQuoteEditable,
  lockInvoiceIfPaidInFull,
  lockQuoteIfAccepted,
} from '@/lib/document-lock.server'
import { unlockInvoice, unlockQuote } from '@/features/invoices/Actions/documentLockActions'
import {
  lockLegacySentInvoices,
  reapplyDesignToLockedInvoices,
} from '@/features/invoices/Actions/legacyDocumentActions'

describe('Shop Fee, Document Locking, Unlocking, and Legacy Snapshot Handling', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getCachedSession).mockResolvedValue({
      user: { id: 'admin-1', name: 'Owner', email: 'owner@sydneyauto.com.au' },
    } as never)
    vi.mocked(getCachedMembership).mockResolvedValue({
      organizationId: 'org-1',
      role: 'owner',
    } as never)
  })

  describe('Shop Fee calculation (Money-exact)', () => {
    it('calculates percentage shop fee capped at configured maximum', () => {
      const cfg = readShopFeeConfig({
        'invoice.shopFeeEnabled': 'true',
        'invoice.shopFeeName': 'Shop supplies',
        'invoice.shopFeeAppliesTo': 'both',
        'invoice.shopFeePercent': '2.5',
        'invoice.shopFeeCap': '60',
      })

      // 2.5% of $400 = $10.00 (below $60 cap)
      const small = calculateShopFee({
        laborSubtotal: Money.fromNumber(250),
        partsSubtotal: Money.fromNumber(150),
        config: cfg,
        documentType: 'invoice',
      })
      expect(small.amount.toNumber()).toBe(10)
      expect(small.name).toBe('Shop supplies')

      // 2.5% of $4000 = $100 -> capped at $60.00
      const large = calculateShopFee({
        laborSubtotal: Money.fromNumber(2000),
        partsSubtotal: Money.fromNumber(2000),
        config: cfg,
        documentType: 'quote',
      })
      expect(large.amount.toNumber()).toBe(60)
    })

    it('skips shop fee on quotes when configured for work orders only', () => {
      const cfg = readShopFeeConfig({
        'invoice.shopFeeEnabled': 'true',
        'invoice.shopFeeAppliesTo': 'work_orders_only',
        'invoice.shopFeePercent': '5',
      })

      const quoteFee = calculateShopFee({
        laborSubtotal: Money.fromNumber(200),
        partsSubtotal: Money.fromNumber(100),
        config: cfg,
        documentType: 'quote',
      })
      expect(quoteFee.amount.toNumber()).toBe(0)

      const woFee = calculateShopFee({
        laborSubtotal: Money.fromNumber(200),
        partsSubtotal: Money.fromNumber(100),
        config: cfg,
        documentType: 'work_order',
      })
      expect(woFee.amount.toNumber()).toBe(15)
    })

    it('includes shopFeeAmount inside calculateInvoiceAmounts totals', () => {
      const amounts = calculateInvoiceAmounts({
        partItems: [{ total: 100 }],
        laborItems: [{ total: 100 }],
        shopFeeAmount: 5,
        payments: [],
        discountType: null,
        discountValue: 0,
        taxRate: 10,
        taxInclusive: false,
        totalAmount: 225.5,
        cost: 0,
      })

      expect(amounts.shopFeeAmount.toNumber()).toBe(5)
      expect(amounts.subtotal.toNumber()).toBe(205)
      expect(amounts.taxAmount.toNumber()).toBe(20.5)
      expect(amounts.displayTotal.toNumber()).toBe(225.5)
    })
  })

  describe('Document Locking & Owner/Admin Unlocking', () => {
    it('blocks editing on locked invoices and quotes', async () => {
      expect(isDocumentLocked({ lockedAt: new Date() })).toBe(true)
      expect(isDocumentLocked({ lockedAt: null })).toBe(false)

      mockServiceFindFirst.mockResolvedValue({
        id: 'sr-1',
        lockedAt: new Date(),
        invoiceNumber: '2026-1001',
      })
      await expect(assertInvoiceEditable('sr-1', 'org-1')).rejects.toThrow(DocumentLockedError)

      mockQuoteFindFirst.mockResolvedValue({
        id: 'q-1',
        lockedAt: new Date(),
        quoteNumber: 'Q-2026-1001',
      })
      await expect(assertQuoteEditable('q-1', 'org-1')).rejects.toThrow(DocumentLockedError)
    })

    it('locks an invoice automatically when paid in full', async () => {
      const mockTx = {
        appSetting: {
          findUnique: vi.fn().mockResolvedValue({ key: 'invoice.lockOnPaid', value: 'true' }),
          findMany: vi.fn().mockResolvedValue([]),
        },
        serviceRecord: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'sr-paid',
            totalAmount: 550,
            cost: 0,
            manuallyPaid: false,
            lockedAt: null,
            payments: [{ amount: 550 }],
            designId: null,
            issuedAt: null,
            issuedDesignSnapshotId: null,
            issuedData: null,
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        organization: {
          findUnique: vi.fn().mockResolvedValue({ name: 'Sydney Auto Care' }),
        },
        documentDesign: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        documentDesignSnapshot: {
          create: vi.fn().mockResolvedValue({ id: 'snap-1' }),
        },
        memberSignature: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
      }

      const locked = await lockInvoiceIfPaidInFull(mockTx as never, 'sr-paid', 'org-1', 'admin-1')
      expect(locked).toBe(true)
      expect(mockTx.serviceRecord.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'sr-paid' },
          data: expect.objectContaining({ lockedAt: expect.any(Date), lockedById: 'admin-1' }),
        })
      )
    })

    it('locks an accepted quote automatically unless disabled', async () => {
      const mockTx = {
        appSetting: {
          findUnique: vi.fn().mockResolvedValue({ key: 'quote.lockOnAccepted', value: 'true' }),
        },
        quote: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'q-1',
            status: 'accepted',
            convertedToId: null,
            lockedAt: null,
          }),
          update: vi.fn().mockResolvedValue({}),
        },
      }

      const locked = await lockQuoteIfAccepted(mockTx as never, 'q-1', 'org-1', null)
      expect(locked).toBe(true)
      expect(mockTx.quote.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'q-1' },
          data: expect.objectContaining({ lockedAt: expect.any(Date) }),
        })
      )
    })

    it('allows owners/admins to unlock documents and denies technicians', async () => {
      mockServiceFindFirst.mockResolvedValue({
        id: 'sr-1',
        vehicleId: 'v-1',
        invoiceNumber: '2026-1001',
        lockedAt: new Date(),
      })
      mockServiceUpdate.mockResolvedValue({ id: 'sr-1', lockedAt: null })

      const okRes = await unlockInvoice('sr-1', 'Correcting part number')
      expect(okRes.success).toBe(true)
      expect(okRes.data?.unlocked).toBe(true)

      vi.mocked(getCachedMembership).mockResolvedValueOnce({
        organizationId: 'org-1',
        role: 'technician',
      } as never)
      const denyRes = await unlockQuote('q-1')
      expect(denyRes.success).toBe(false)
      expect(denyRes.error).toMatch(/insufficient permissions|owner or admin/i)
    })
  })

  describe('Legacy Document Handling', () => {
    it('locks sent legacy invoices and re-applies visual design without altering totals', async () => {
      mockServiceFindMany.mockResolvedValueOnce([{ id: 'sr-legacy-1' }])
      mockServiceFindFirst.mockResolvedValue({
        id: 'sr-legacy-1',
        designId: null,
        issuedAt: null,
        issuedDesignSnapshotId: null,
        issuedData: null,
      })
      mockAppSettingFindMany.mockResolvedValue([])
      mockDocDesignFindFirst.mockResolvedValue(null)
      mockSnapshotCreate.mockResolvedValue({ id: 'snap-legacy-1' })
      mockMemberSigFindUnique.mockResolvedValue(null)
      mockServiceCount.mockResolvedValue(0)
      mockServiceUpdate.mockResolvedValue({})

      const freezeRes = await lockLegacySentInvoices()
      expect(freezeRes.success).toBe(true)
      expect(freezeRes.data?.locked).toBe(1)

      mockServiceFindMany.mockResolvedValueOnce([
        { id: 'sr-legacy-1', issuedDesignSnapshotId: 'snap-legacy-1', issuedData: {} },
      ])
      mockSnapshotCreate.mockResolvedValue({ id: 'snap-reapplied-2' })

      const reapplyRes = await reapplyDesignToLockedInvoices()
      expect(reapplyRes.success).toBe(true)
      expect(reapplyRes.data?.updated).toBe(1)

      // Ensure financial columns are never written during design re-application
      const lastUpdateCall = mockServiceUpdate.mock.calls.at(-1)?.[0]
      expect(lastUpdateCall?.data).not.toHaveProperty('totalAmount')
      expect(lastUpdateCall?.data).not.toHaveProperty('subtotal')
      expect(lastUpdateCall?.data).not.toHaveProperty('taxAmount')
    })
  })
})
