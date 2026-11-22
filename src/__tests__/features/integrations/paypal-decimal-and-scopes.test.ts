import { describe, it, expect } from 'vitest'
import { formatPayPalAmount } from '@/features/integrations/Adapters/paypalAdapter'
import { XERO_AUTH_CONFIG } from '@/features/integrations/Adapters/xeroAdapter'
import {
  ODOMETER_JUMP_THRESHOLD_KM,
  isOdometerJump,
  validateMileageReading,
} from '@/features/vehicles/Lib/odometer'

describe('External Providers, Money Formatting & Hub Meter Invariants (D11, D12, A6, A7)', () => {
  describe('PayPal Decimal String Conversion (Exact Cents Boundary)', () => {
    it('formats exact dollar boundaries correctly', () => {
      expect(formatPayPalAmount(100)).toBe('1.00')
      expect(formatPayPalAmount(200)).toBe('2.00')
      expect(formatPayPalAmount(10000)).toBe('100.00')
    })

    it('formats single cent boundaries correctly', () => {
      expect(formatPayPalAmount(0)).toBe('0.00')
      expect(formatPayPalAmount(1)).toBe('0.01')
      expect(formatPayPalAmount(5)).toBe('0.05')
      expect(formatPayPalAmount(99)).toBe('0.99')
    })

    it('formats arbitrary cents amounts to exact 2-decimal string', () => {
      expect(formatPayPalAmount(10050)).toBe('100.50')
      expect(formatPayPalAmount(1234567)).toBe('12345.67')
      expect(formatPayPalAmount(499)).toBe('4.99')
    })
  })

  describe('Xero OAuth Scopes Invariant', () => {
    it('matches exact required scopes for contacts, transactions, and offline access', () => {
      expect(XERO_AUTH_CONFIG.scopes).toContain('accounting.transactions')
      expect(XERO_AUTH_CONFIG.scopes).toContain('accounting.contacts')
      expect(XERO_AUTH_CONFIG.scopes).toContain('offline_access')
      expect(XERO_AUTH_CONFIG.scopeSeparator).toBe(' ')
    })
  })

  describe('Odometer & Hub Meter Jump Thresholds (Amendment A6)', () => {
    it('configures the warning threshold to 5,000 km', () => {
      expect(ODOMETER_JUMP_THRESHOLD_KM).toBe(5000)
    })

    it('flags jumps exceeding 5,000 km as requiring confirmation', () => {
      // Common typo: 120,000 -> 1,200,000 (+1,080,000 km jump)
      expect(isOdometerJump(120000, 1200000)).toBe(true)
      const res = validateMileageReading(120000, 1200000)
      expect(res.requiresConfirmation).toBe(true)
      expect(res.warning).toContain('Large mileage jump')

      // Jump of 5,500 km
      expect(isOdometerJump(50000, 55500)).toBe(true)
    })

    it('accepts normal service intervals without warning', () => {
      // Normal routine service: +3,000 km
      expect(isOdometerJump(50000, 53000)).toBe(false)
      const res = validateMileageReading(50000, 53000)
      expect(res.valid).toBe(true)
      expect(res.requiresConfirmation).toBe(false)
    })

    it('flags backwards readings for replacement/swap verification', () => {
      const res = validateMileageReading(50000, 45000)
      expect(res.valid).toBe(true)
      expect(res.requiresConfirmation).toBe(true)
      expect(res.warning).toContain('lower than previous reading')
    })
  })
})
