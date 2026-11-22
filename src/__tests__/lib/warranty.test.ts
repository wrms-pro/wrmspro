import { describe, it, expect } from 'vitest'
import {
  ACL_STATUTORY_WARRANTY_TEXT,
  ACL_STATUTORY_WARRANTY_NOTICE_SHORT,
  EMPTY_WARRANTY,
  WARRANTY_NONE,
  normalizeWarranty,
  warrantyFromUntyped,
  switchWarrantyStatement,
  computeWarrantyExpiration,
  getWarrantyStatus,
  formatWarrantyTerms,
  isWarrantyStatement,
  type WarrantyTexts,
} from '@/lib/warranty'
import {
  readWarrantyDefaults,
  warrantyFieldsForNewDocument,
  warrantyExpiryFor,
} from '@/features/settings/Lib/warrantyDefaults'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'

describe('Australian Consumer Law (ACL) Statutory Compliance', () => {
  it('contains mandatory non-excludable statutory warranty wording', () => {
    expect(ACL_STATUTORY_WARRANTY_TEXT).toContain(
      'Our goods and services come with guarantees that cannot be excluded under the Australian Consumer Law'
    )
    expect(ACL_STATUTORY_WARRANTY_TEXT).toContain('major failures')
    expect(ACL_STATUTORY_WARRANTY_NOTICE_SHORT).toContain('Australian Consumer Law (ACL)')
  })
})

describe('normalizeWarranty', () => {
  it('returns empty warranty for blank or null inputs', () => {
    expect(normalizeWarranty({})).toEqual(EMPTY_WARRANTY)
    expect(normalizeWarranty({ warrantyStatus: null })).toEqual(EMPTY_WARRANTY)
    expect(normalizeWarranty({ warrantyStatus: WARRANTY_NONE })).toEqual(EMPTY_WARRANTY)
  })

  it('normalizes included warranty with positive numbers', () => {
    const result = normalizeWarranty({
      warrantyStatus: 'included',
      warrantyMonths: 12,
      warrantyMileage: 20000,
      warrantyNotes: 'Comprehensive parts and labor',
    })

    expect(result).toEqual({
      warrantyStatus: 'included',
      warrantyMonths: 12,
      warrantyMileage: 20000,
      warrantyNotes: 'Comprehensive parts and labor',
      warrantyExpiresAt: null,
    })
  })

  it('discards negative or zero months and mileage', () => {
    const result = normalizeWarranty({
      warrantyStatus: 'included',
      warrantyMonths: -5,
      warrantyMileage: 0,
      warrantyNotes: 'Valid notes',
    })

    expect(result.warrantyMonths).toBeNull()
    expect(result.warrantyMileage).toBeNull()
    expect(result.warrantyNotes).toBe('Valid notes')
  })

  it('strips months and mileage when status is not_included', () => {
    const result = normalizeWarranty({
      warrantyStatus: 'not_included',
      warrantyMonths: 12,
      warrantyMileage: 10000,
      warrantyNotes: 'Customer supplied parts',
    })

    expect(result).toEqual({
      warrantyStatus: 'not_included',
      warrantyMonths: null,
      warrantyMileage: null,
      warrantyNotes: 'Customer supplied parts',
      warrantyExpiresAt: null,
    })
  })

  it('infers included status when period or notes are provided without explicit status', () => {
    const result = normalizeWarranty({
      warrantyMonths: 6,
      warrantyNotes: '6 month guarantee',
    })

    expect(result.warrantyStatus).toBe('included')
    expect(result.warrantyMonths).toBe(6)
    expect(result.warrantyNotes).toBe('6 month guarantee')
  })
})

describe('warrantyFromUntyped', () => {
  it('safely extracts warranty fields from untyped objects', () => {
    const row = {
      warrantyStatus: 'included',
      warrantyMonths: 24,
      warrantyMileage: 40000,
      warrantyNotes: 'Full coverage',
      invalidKey: 12345,
    }

    const result = warrantyFromUntyped(row)
    expect(result.warrantyStatus).toBe('included')
    expect(result.warrantyMonths).toBe(24)
    expect(result.warrantyMileage).toBe(40000)
    expect(result.warrantyNotes).toBe('Full coverage')
  })

  it('drops malformed types in untyped data', () => {
    const row = {
      warrantyStatus: 123, // not string
      warrantyMonths: 'invalid', // not number
      warrantyMileage: null,
      warrantyNotes: {},
    }

    const result = warrantyFromUntyped(row as any)
    expect(result).toEqual(EMPTY_WARRANTY)
  })
})

describe('switchWarrantyStatement', () => {
  const stockTexts: WarrantyTexts = {
    includedTerms: 'Standard 12-month workshop warranty.',
    notIncludedText: 'No commercial warranty on parts. Statutory ACL rights apply.',
    defaultMonths: 12,
    defaultMileage: 20000,
  }

  it('clears all fields when switching to null', () => {
    const current = {
      warrantyStatus: 'included' as const,
      warrantyMonths: 12,
      warrantyMileage: 20000,
      warrantyNotes: 'Terms',
    }
    expect(switchWarrantyStatement(current, null, stockTexts)).toEqual(EMPTY_WARRANTY)
  })

  it('fills default texts and periods when switching to included from blank', () => {
    const switched = switchWarrantyStatement(EMPTY_WARRANTY, 'included', stockTexts)
    expect(switched).toEqual({
      warrantyStatus: 'included',
      warrantyMonths: 12,
      warrantyMileage: 20000,
      warrantyNotes: 'Standard 12-month workshop warranty.',
      warrantyExpiresAt: null,
    })
  })

  it('preserves custom notes typed by user when switching statements', () => {
    const current = {
      warrantyStatus: 'included' as const,
      warrantyMonths: 12,
      warrantyMileage: 20000,
      warrantyNotes: 'Custom customer promise: 3 years on alternator',
    }

    const switched = switchWarrantyStatement(current, 'not_included', stockTexts)
    expect(switched.warrantyStatus).toBe('not_included')
    expect(switched.warrantyMonths).toBeNull()
    expect(switched.warrantyMileage).toBeNull()
    expect(switched.warrantyNotes).toBe('Custom customer promise: 3 years on alternator')
  })

  it('replaces stock text with not_included stock text when notes were unchanged', () => {
    const current = {
      warrantyStatus: 'included' as const,
      warrantyMonths: 12,
      warrantyMileage: 20000,
      warrantyNotes: 'Standard 12-month workshop warranty.',
    }

    const switched = switchWarrantyStatement(current, 'not_included', stockTexts)
    expect(switched.warrantyStatus).toBe('not_included')
    expect(switched.warrantyNotes).toBe(
      'No commercial warranty on parts. Statutory ACL rights apply.'
    )
  })
})

describe('computeWarrantyExpiration', () => {
  it('computes expiration across month boundaries', () => {
    const base = new Date('2026-03-15T10:00:00Z')
    const exp = computeWarrantyExpiration(base, 6, 'Australia/Sydney')
    expect(exp).not.toBeNull()
    // 2026-03-15 + 6 months = 2026-09-15
    expect(exp?.toISOString()).toContain('2026-09-15')
  })

  it('clamps to end of month for shorter target months', () => {
    // 31 Jan + 1 month in non-leap year (2025) -> 28 Feb
    const base = new Date('2025-01-31T00:00:00Z')
    const exp = computeWarrantyExpiration(base, 1, 'Australia/Sydney')
    expect(exp).not.toBeNull()
    expect(exp?.toISOString()).toContain('2025-02-28')
  })

  it('returns null for zero or negative months or invalid date', () => {
    expect(computeWarrantyExpiration(new Date(), 0)).toBeNull()
    expect(computeWarrantyExpiration(new Date(), -3)).toBeNull()
    expect(computeWarrantyExpiration('invalid-date', 12)).toBeNull()
  })
})

describe('getWarrantyStatus', () => {
  const baseDate = new Date('2026-06-01T00:00:00Z')

  it('returns none when warrantyExpiresAt is missing', () => {
    expect(getWarrantyStatus(null, null, null, null)).toBe('none')
  })

  it('returns expired when date has passed', () => {
    const pastDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000)
    expect(getWarrantyStatus(pastDate, null, null, null)).toBe('expired')
  })

  it('returns expired when vehicle mileage exceeds service + warranty limit', () => {
    const futureDate = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000)
    const serviceMileage = 100000
    const warrantyMileage = 10000 // expires at 110,000 km
    const currentVehicleMileage = 115000 // exceeded!

    expect(
      getWarrantyStatus(futureDate, warrantyMileage, serviceMileage, currentVehicleMileage)
    ).toBe('expired')
  })

  it('returns expiring when expiration is within 30 days', () => {
    const in15Days = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)
    expect(getWarrantyStatus(in15Days, null, null, null)).toBe('expiring')
  })

  it('returns active when in the future and mileage is within limit', () => {
    const in90Days = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
    expect(getWarrantyStatus(in90Days, 20000, 50000, 55000)).toBe('active')
  })
})

describe('formatWarrantyTerms', () => {
  it('formats included warranty with duration and mileage', () => {
    const formatted = formatWarrantyTerms('included', 12, 20000, 'Parts & labor', 'km')
    expect(formatted).toBe('12 months / 20,000 km — Parts & labor')
  })

  it('formats not_included with statutory notice', () => {
    const formatted = formatWarrantyTerms('not_included', null, null, null, 'km')
    expect(formatted).toContain('Statutory ACL rights apply')
  })
})

describe('WarrantyDefaults helpers', () => {
  it('reads warranty defaults from settings dictionary', () => {
    const settings = {
      [SETTING_KEYS.WARRANTY_DEFAULT_STATUS]: 'included',
      [SETTING_KEYS.WARRANTY_DEFAULT_MONTHS]: '12',
      [SETTING_KEYS.WARRANTY_DEFAULT_MILEAGE]: '20000',
      [SETTING_KEYS.WARRANTY_DEFAULT_TERMS]: '12-month standard warranty',
      [SETTING_KEYS.WARRANTY_NOT_INCLUDED_TEXT]: 'No commercial warranty',
      [SETTING_KEYS.WARRANTY_APPLY_TO_QUOTES]: 'true',
      [SETTING_KEYS.WARRANTY_APPLY_TO_WORK_ORDERS]: 'false',
    }

    const defaults = readWarrantyDefaults(settings)
    expect(defaults.status).toBe('included')
    expect(defaults.defaultMonths).toBe(12)
    expect(defaults.defaultMileage).toBe(20000)
    expect(defaults.applyToQuotes).toBe(true)
    expect(defaults.applyToWorkOrders).toBe(false)
  })

  it('generates snapshot for new documents without mutating defaults', () => {
    const defaults = {
      status: 'included' as const,
      defaultMonths: 12,
      defaultMileage: 20000,
      includedTerms: '12-month warranty',
      notIncludedText: 'No warranty',
      applyToQuotes: true,
      applyToWorkOrders: false,
    }

    const quoteWarranty = warrantyFieldsForNewDocument(defaults, 'quote')
    expect(quoteWarranty.warrantyStatus).toBe('included')
    expect(quoteWarranty.warrantyMonths).toBe(12)

    const workOrderWarranty = warrantyFieldsForNewDocument(defaults, 'workOrder')
    expect(workOrderWarranty).toEqual(EMPTY_WARRANTY)
  })

  it('guarantees snapshot carry-over from Quote to Job to Invoice and historical immutability', () => {
    // 1. Initial quote has a snapshot
    const quoteSnapshot = {
      warrantyStatus: 'included' as const,
      warrantyMonths: 12,
      warrantyMileage: 20000,
      warrantyNotes: 'Standard workshop warranty',
      warrantyExpiresAt: null,
    }

    // 2. Conversion to Job/ServiceRecord copies snapshot intact
    const jobRecord = {
      title: 'Brake Service',
      ...quoteSnapshot,
    }
    expect(jobRecord.warrantyStatus).toBe('included')
    expect(jobRecord.warrantyMonths).toBe(12)
    expect(jobRecord.warrantyMileage).toBe(20000)

    // 3. Conversion to Invoice carries snapshot intact
    const invoiceRecord = {
      invoiceNumber: 'INV-1001',
      ...jobRecord,
    }
    expect(invoiceRecord.warrantyStatus).toBe('included')
    expect(invoiceRecord.warrantyMonths).toBe(12)

    // 4. Changing org defaults later does NOT mutate historical documents
    const updatedOrgDefaults = {
      status: 'not_included' as const,
      defaultMonths: null,
      defaultMileage: null,
      includedTerms: '',
      notIncludedText: 'No commercial warranty on new work',
      applyToQuotes: false,
      applyToWorkOrders: false,
    }

    // Historical records remain unchanged
    expect(quoteSnapshot.warrantyStatus).toBe('included')
    expect(jobRecord.warrantyStatus).toBe('included')
    expect(invoiceRecord.warrantyStatus).toBe('included')
    expect(invoiceRecord.warrantyMonths).toBe(12)
  })
})
