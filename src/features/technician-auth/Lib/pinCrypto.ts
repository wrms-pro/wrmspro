import { createHash, randomBytes } from 'crypto'

export function hashPin(pin: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${pin}`).digest('hex')
}

export function generatePinSalt(): string {
  return randomBytes(8).toString('hex')
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin)
}

export function verifyHashedPin(pin: string, storedHashedPin: string): boolean {
  const parts = storedHashedPin.split(':')
  if (parts.length !== 2) return false
  const [salt, expectedHash] = parts
  const computed = hashPin(pin, salt)
  return computed === expectedHash
}
