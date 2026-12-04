import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const ENCRYPTED_PREFIX = 'enc:v1:'

function getSecretKey(): Buffer {
  const secret =
    process.env.BETTER_AUTH_SECRET ||
    process.env.CRON_SECRET ||
    'wrms-pro-settings-encryption-key-fallback'
  return createHash('sha256').update(secret).digest()
}

/**
 * Encrypts a credential at rest using AES-256-GCM so raw API keys are never
 * stored in plaintext inside `app_settings`.
 */
export function encryptSecret(plaintext: string): string {
  const trimmed = plaintext.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith(ENCRYPTED_PREFIX)) return trimmed

  const iv = randomBytes(12)
  const key = getSecretKey()
  const cipher = createCipheriv(ALGORITHM, key, iv)

  let encrypted = cipher.update(trimmed, 'utf8', 'hex')
  encrypted += cipher.final('hex')
  const authTag = cipher.getAuthTag().toString('hex')

  return `${ENCRYPTED_PREFIX}${iv.toString('hex')}:${authTag}:${encrypted}`
}

/**
 * Decrypts an `enc:v1:` credential payload. Legacy unprefixed plaintext values
 * are returned trimmed so existing rows remain readable until rotated.
 */
export function decryptSecret(storedValue: string): string {
  const trimmed = storedValue.trim()
  if (!trimmed) return ''
  if (!trimmed.startsWith(ENCRYPTED_PREFIX)) return trimmed

  const payload = trimmed.slice(ENCRYPTED_PREFIX.length)
  const parts = payload.split(':')
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted setting payload.')
  }

  const [ivHex, authTagHex, cipherHex] = parts
  const iv = Buffer.from(ivHex, 'hex')
  const authTag = Buffer.from(authTagHex, 'hex')
  const decipher = createDecipheriv(ALGORITHM, getSecretKey(), iv)
  decipher.setAuthTag(authTag)

  let decrypted = decipher.update(cipherHex, 'hex', 'utf8')
  decrypted += decipher.final('utf8')
  return decrypted
}

export function isEncryptedSecret(value: string): boolean {
  return value.startsWith(ENCRYPTED_PREFIX)
}
