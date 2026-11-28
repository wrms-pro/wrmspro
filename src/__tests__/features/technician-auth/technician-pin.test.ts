import { describe, it, expect } from 'vitest'
import {
  hashPin,
  generatePinSalt,
  isValidPinFormat,
  verifyHashedPin,
} from '@/features/technician-auth/Lib/pinCrypto'

describe('Technician Kiosk Quick Floor PIN Security', () => {
  it('validates 4-to-6 numeric digits strictly', () => {
    expect(isValidPinFormat('1234')).toBe(true)
    expect(isValidPinFormat('987654')).toBe(true)
    expect(isValidPinFormat('0000')).toBe(true)

    // Invalid
    expect(isValidPinFormat('123')).toBe(false) // too short
    expect(isValidPinFormat('1234567')).toBe(false) // too long
    expect(isValidPinFormat('abcd')).toBe(false) // non-numeric
    expect(isValidPinFormat('12a4')).toBe(false) // mixed
  })

  it('hashes PIN with unique salt deterministically', () => {
    const salt = 'abcdef1234567890'
    const hash1 = hashPin('4321', salt)
    const hash2 = hashPin('4321', salt)

    expect(hash1).toBe(hash2)
    expect(hash1).toHaveLength(64) // SHA-256
  })

  it('produces different hashes for different salts with same PIN', () => {
    const salt1 = generatePinSalt()
    const salt2 = generatePinSalt()

    expect(salt1).not.toBe(salt2)
    const hash1 = hashPin('1234', salt1)
    const hash2 = hashPin('1234', salt2)
    expect(hash1).not.toBe(hash2)
  })

  it('verifies correct PIN against stored salt:hash string', () => {
    const pin = '5678'
    const salt = generatePinSalt()
    const stored = `${salt}:${hashPin(pin, salt)}`

    expect(verifyHashedPin('5678', stored)).toBe(true)
    expect(verifyHashedPin('0000', stored)).toBe(false)
    expect(verifyHashedPin('5679', stored)).toBe(false)
  })

  it('gracefully handles malformed stored hashes', () => {
    expect(verifyHashedPin('1234', 'malformed-string-without-salt')).toBe(false)
    expect(verifyHashedPin('1234', '')).toBe(false)
  })
})
