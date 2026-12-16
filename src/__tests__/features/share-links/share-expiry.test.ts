import { describe, expect, it } from 'vitest'
import {
  FRESH_SHARE_LINK,
  invoicePayment,
  isShareExpired,
  readShareExpiryRules,
  SHARE_EXPIRY_DEFAULT_DAYS,
  shareExpiry,
  shareOpenUntilDay,
} from '@/lib/share-expiry'

const SYDNEY = 'Australia/Sydney'

describe('share expiry rules', () => {
  it('defaults invoice links to afterPayment and quotes/inspections to afterSharing', () => {
    const rules = readShareExpiryRules({})
    expect(rules).toEqual({
      invoice: { mode: 'afterPayment', days: SHARE_EXPIRY_DEFAULT_DAYS },
      quote: { mode: 'afterSharing', days: SHARE_EXPIRY_DEFAULT_DAYS },
      inspection: { mode: 'afterSharing', days: SHARE_EXPIRY_DEFAULT_DAYS },
    })
  })

  it('honors stored modes and bounds days to [1, 3650]', () => {
    const rules = readShareExpiryRules({
      'shareLinks.invoiceExpiry': 'never',
      'shareLinks.quoteExpiry': 'afterSharing',
      'shareLinks.quoteExpiryDays': '99999',
      'shareLinks.inspectionExpiryDays': '0',
    })
    expect(rules.invoice.mode).toBe('never')
    expect(rules.quote).toEqual({ mode: 'afterSharing', days: 3650 })
    expect(rules.inspection).toEqual({ mode: 'afterSharing', days: 30 })
  })
})

describe('invoicePayment exact arithmetic', () => {
  it('treats unpaid invoices as unpaid and settled ones as paid on last payment date', () => {
    const t1 = new Date('2026-12-01T02:00:00Z')
    const t2 = new Date('2026-12-05T03:00:00Z')

    expect(
      invoicePayment({
        totalAmount: '110.0000',
        manuallyPaid: false,
        manuallyPaidAt: null,
        payments: [{ amount: '50.0000', date: t1 }],
      })
    ).toEqual({ paid: false, at: null })

    expect(
      invoicePayment({
        totalAmount: '110.0000',
        manuallyPaid: false,
        manuallyPaidAt: null,
        payments: [
          { amount: '50.0000', date: t1 },
          { amount: '60.0000', date: t2 },
        ],
      })
    ).toEqual({ paid: true, at: t2 })

    expect(
      invoicePayment({
        totalAmount: '110.0000',
        manuallyPaid: true,
        manuallyPaidAt: t2,
        payments: [],
      })
    ).toEqual({ paid: true, at: t2 })
  })
})

describe('shareExpiry resolution & expiration', () => {
  const baseFacts = {
    sharedAt: new Date('2026-12-01T01:00:00Z'),
    renewedAt: null,
    expiresAt: null,
    neverExpires: false,
  }

  it('keeps unpaid invoices open under afterPayment and expires after payment', () => {
    const unpaid = shareExpiry(
      { ...baseFacts, payment: { paid: false, at: null } },
      { mode: 'afterPayment', days: 7 },
      SYDNEY
    )
    expect(unpaid).toEqual({ kind: 'untilPaid', source: 'workshop' })
    expect(isShareExpired(unpaid, new Date('2030-01-01T00:00:00Z'))).toBe(false)

    const paidAt = new Date('2026-12-01T02:00:00Z') // 13:00 AEDT on Dec 1 -> 7 days after = end of Dec 8 AEDT
    const paid = shareExpiry(
      { ...baseFacts, payment: { paid: true, at: paidAt } },
      { mode: 'afterPayment', days: 7 },
      SYDNEY
    )
    expect(paid.kind).toBe('date')
    if (paid.kind === 'date') {
      expect(isShareExpired(paid, new Date('2026-12-08T12:00:00Z'))).toBe(false)
      expect(isShareExpired(paid, new Date('2026-12-09T00:00:00Z'))).toBe(true)
      expect(shareOpenUntilDay(paid, SYDNEY, new Date('2026-12-02T00:00:00Z'))).toEqual(paid.at)
    }
  })

  it('lets per-document neverExpires and explicit expiresAt override workshop rules', () => {
    const forcedNever = shareExpiry(
      { ...baseFacts, neverExpires: true, expiresAt: new Date('2020-01-01T00:00:00Z') },
      { mode: 'afterSharing', days: 1 },
      SYDNEY
    )
    expect(forcedNever).toEqual({ kind: 'never', source: 'document' })

    const explicitDate = new Date('2026-12-20T12:59:59.999Z')
    const forcedDate = shareExpiry(
      { ...baseFacts, expiresAt: explicitDate },
      { mode: 'never', days: 30 },
      SYDNEY
    )
    expect(forcedDate).toEqual({ kind: 'date', at: explicitDate, source: 'document' })
  })

  it('exposes FRESH_SHARE_LINK reset fields', () => {
    expect(FRESH_SHARE_LINK).toEqual({
      shareExpiresAt: null,
      shareNeverExpires: false,
      shareRenewedAt: null,
    })
  })
})
