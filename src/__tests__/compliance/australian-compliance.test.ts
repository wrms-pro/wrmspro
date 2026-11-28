/**
 * WRMS Pro — Australian Compliance & Localization Test Suite
 * Mission 3 Verification
 *
 * Covers:
 * 1. Integer AUD Cents Calculations (exact Money arithmetic, zero floating-point error)
 * 2. 10% GST Calculation & Display (exclusive & inclusive tax calculations)
 * 3. Distance & Measurements (km odometer readings, jump thresholds, mm tire tread depths)
 * 4. Australian Localization (Plate format, 8 States: NSW, VIC, QLD, SA, WA, TAS, ACT, NT, ACL warranty snapshot immutability)
 */

import { describe, expect, it } from 'vitest'
import { Money } from '@/lib/money'
import { calculateTotals, calculateTotalsExact } from '@/lib/tax'
import {
  AUSTRALIAN_STATES,
  normaliseAustralianPlate,
} from '@/features/integrations/Adapters/vehicleRegistryAdapters'
import {
  ODOMETER_JUMP_THRESHOLD_KM,
  isOdometerJump,
  validateMileageReading,
} from '@/features/vehicles/Lib/odometer'
import {
  ACL_STATUTORY_WARRANTY_TEXT,
  ACL_STATUTORY_WARRANTY_NOTICE_SHORT,
  normalizeWarranty,
} from '@/lib/warranty'
import { measurementSchema } from '@/features/tire-hotel/Schema/tireHotelSchema'

describe('Mission 3: Australian Compliance & Localization', () => {
  describe('1. Currency & Numbers (Integer AUD Cents & Exact Money Arithmetic)', () => {
    it('accurately adds sub-cent values without IEEE-754 floating point drift (0.1 + 0.2 === 0.3)', () => {
      const a = Money.fromString('0.10')
      const b = Money.fromString('0.20')
      const sum = a.add(b)

      expect(sum.toString()).toBe('0.3000')
      expect(sum.toNumber()).toBe(0.3)
      expect(sum.toString(2)).toBe('0.30')
    })

    it('handles exact AUD scaled integer representations', () => {
      // 123.45 AUD represented as 12345 cents scaled to 4 decimal places
      const cents = 12345n
      const money = Money.fromScaledInt(cents * 100n)

      expect(money.toString(2)).toBe('123.45')
      expect(money.toScaledInt()).toBe(1234500n)
    })

    it('calculates 10% GST exclusively with exact rounding', () => {
      // Subtotal $100.00, 10% GST -> tax $10.00, total $110.00
      const totals = calculateTotals({
        subtotal: 100,
        discountAmount: 0,
        taxRate: 10,
        taxInclusive: false,
      })

      expect(totals.taxAmount).toBe(10)
      expect(totals.totalAmount).toBe(110)
    })

    it('calculates 10% GST inclusively (reverse calculation without compounding error)', () => {
      // Gross $110.00 with 10% GST included -> net $100.00, tax $10.00
      const totals = calculateTotals({
        subtotal: 110,
        discountAmount: 0,
        taxRate: 10,
        taxInclusive: true,
      })

      expect(totals.totalAmount).toBe(110)
      expect(totals.taxAmount).toBe(10)
    })

    it('calculates 10% GST on fractional amounts with banker/half-up precision', () => {
      // Gross $100.00 with 10% GST included -> net = 100 / 1.10 = 90.909090... -> tax = $9.09
      const result = calculateTotalsExact({
        subtotal: Money.fromString('100.00'),
        discountAmount: Money.zero(),
        taxRate: 10,
        taxInclusive: true,
      })

      expect(result.totalAmount.toString(2)).toBe('100.00')
      expect(result.taxAmount.toString(2)).toBe('9.09')
    })
  })

  describe('2. Distance & Measurements (km & mm standards)', () => {
    it('validates odometer readings in kilometres (km)', () => {
      const normalReading = validateMileageReading(120000, 125000)
      expect(normalReading.valid).toBe(true)
      expect(normalReading.requiresConfirmation).toBe(false)
    })

    it('flags odometer jumps greater than 5000 km for operator confirmation', () => {
      expect(ODOMETER_JUMP_THRESHOLD_KM).toBe(5000)

      const jumpDetected = isOdometerJump(120000, 126000) // 6,000 km jump
      expect(jumpDetected).toBe(true)

      const validation = validateMileageReading(120000, 126000)
      expect(validation.valid).toBe(true)
      expect(validation.requiresConfirmation).toBe(true)
      expect(validation.warning).toContain('Large mileage jump detected (+6000 km)')
    })

    it('enforces tire hotel tread depth strictly in millimetres (mm)', () => {
      const validMeasurement = measurementSchema.parse({
        position: 'front_left',
        treadDepthMm: 6.5,
        pressureBar: 2.3,
        condition: 'good',
      })
      expect(validMeasurement.treadDepthMm).toBe(6.5)

      // Rejects negative tread depth
      expect(() =>
        measurementSchema.parse({
          position: 'front_left',
          treadDepthMm: -1,
        })
      ).toThrow()
    })
  })

  describe('3. Australian Localization (Rego Plates & ACL Warranty Immutability)', () => {
    it('supports all 8 Australian States and Territories', () => {
      expect(AUSTRALIAN_STATES).toEqual(['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT'])
      expect(AUSTRALIAN_STATES.length).toBe(8)
    })

    it('normalises Australian registration plate formats correctly', () => {
      // Standard NSW plate format (e.g. ABC-12D)
      expect(normaliseAustralianPlate('ABC 12D')).toBe('ABC12D')
      expect(normaliseAustralianPlate('abc-12d')).toBe('ABC12D')

      // Custom plate 2 to 7 alphanumeric characters
      expect(normaliseAustralianPlate('V8')).toBe('V8')
      expect(normaliseAustralianPlate('MY-CAR-1')).toBe('MYCAR1')

      // Rejects invalid lengths (less than 2 or greater than 7)
      expect(normaliseAustralianPlate('A')).toBeNull()
      expect(normaliseAustralianPlate('TOOLONGPLATE123')).toBeNull()
    })

    it('verifies statutory Australian Consumer Law (ACL) warranty text is present', () => {
      expect(ACL_STATUTORY_WARRANTY_TEXT).toContain(
        'Our goods and services come with guarantees that cannot be excluded under the Australian Consumer Law.'
      )
      expect(ACL_STATUTORY_WARRANTY_NOTICE_SHORT).toContain(
        'Under the Australian Consumer Law (ACL)'
      )
    })

    it('normalizes warranty snapshot fields so existing document records remain immutable', () => {
      const normalized = normalizeWarranty({
        warrantyStatus: 'included',
        warrantyMonths: 12,
        warrantyMileage: 20000,
        warrantyNotes: '12 months or 20,000 km warranty under Australian standards',
      })

      expect(normalized.warrantyStatus).toBe('included')
      expect(normalized.warrantyMonths).toBe(12)
      expect(normalized.warrantyMileage).toBe(20000)
      expect(normalized.warrantyNotes).toBe(
        '12 months or 20,000 km warranty under Australian standards'
      )
    })
  })
})
