import { describe, it, expect } from 'vitest'
import {
  encryptBackupData,
  decryptBackupData,
  computeSha256,
} from '@/features/settings/data/Lib/backupCrypto'

describe('Encrypted Backup Cryptography Engine (AES-256-GCM)', () => {
  it('encrypts and decrypts payload in a clean round-trip', () => {
    const original = JSON.stringify({
      workshop: 'Sydney Auto Performance',
      customers: 154,
      revenueAudit: 98450.25,
      notes: 'Confidential customer and vehicle maintenance records',
    })

    const encrypted = encryptBackupData(original)
    expect(encrypted).not.toContain('Sydney Auto Performance')
    expect(encrypted.split(':')).toHaveLength(3) // iv:authTag:ciphertext

    const decrypted = decryptBackupData(encrypted)
    expect(decrypted).toBe(original)
  })

  it('detects tampering and rejects corrupted ciphertext with authentication error', () => {
    const original = 'Important database backup'
    const encrypted = encryptBackupData(original)
    const [iv, authTag, cipher] = encrypted.split(':')

    // Tamper with one character of ciphertext
    const tamperedCipher = cipher.slice(0, -2) + (cipher.endsWith('aa') ? 'bb' : 'aa')
    const tamperedPayload = `${iv}:${authTag}:${tamperedCipher}`

    expect(() => decryptBackupData(tamperedPayload)).toThrow()
  })

  it('rejects malformed payload strings lacking 3-part format', () => {
    expect(() => decryptBackupData('not-valid-hex-payload')).toThrow(
      'Malformed encrypted backup payload.'
    )
    expect(() => decryptBackupData('part1:part2')).toThrow('Malformed encrypted backup payload.')
  })

  it('computes deterministic SHA-256 checksums', () => {
    const data = 'WRMS Pro Backup 2026-11-22'
    const hash1 = computeSha256(data)
    const hash2 = computeSha256(data)

    expect(hash1).toBe(hash2)
    expect(hash1).toHaveLength(64)
  })
})
