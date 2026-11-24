import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'crypto'

const ALGORITHM = 'aes-256-gcm'

/**
 * Returns a 32-byte key derived from server environment secret or fallback.
 */
function getMasterKey(): Buffer {
  const secret =
    process.env.BETTER_AUTH_SECRET ||
    process.env.CRON_SECRET ||
    'wrms-pro-master-backup-secret-key-32b'
  return createHash('sha256').update(secret).digest()
}

/**
 * Encrypts a plaintext string into a hex payload containing IV, Auth Tag, and Ciphertext.
 */
export function encryptBackupData(plaintext: string): string {
  const iv = randomBytes(12)
  const key = getMasterKey()
  const cipher = createCipheriv(ALGORITHM, key, iv)

  let encrypted = cipher.update(plaintext, 'utf8', 'hex')
  encrypted += cipher.final('hex')
  const authTag = cipher.getAuthTag().toString('hex')

  return `${iv.toString('hex')}:${authTag}:${encrypted}`
}

/**
 * Decrypts an encrypted hex payload.
 */
export function decryptBackupData(encryptedPayload: string): string {
  const parts = encryptedPayload.split(':')
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted backup payload.')
  }

  const [ivHex, authTagHex, cipherHex] = parts
  const iv = Buffer.from(ivHex, 'hex')
  const authTag = Buffer.from(authTagHex, 'hex')
  const key = getMasterKey()

  const decipher = createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(authTag)

  let decrypted = decipher.update(cipherHex, 'hex', 'utf8')
  decrypted += decipher.final('utf8')
  return decrypted
}

/**
 * Generates a SHA-256 checksum hex string.
 */
export function computeSha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}
