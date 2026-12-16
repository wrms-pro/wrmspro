/**
 * Sealed integration credentials at rest (AES-256-GCM).
 *
 * Adapted from TorqVoice (Elastic License 2.0) for WRMS Pro.
 * Third-party OAuth tokens and static secrets are sealed before touching
 * `integration_connections.credentials`. Uses `INTEGRATIONS_ENCRYPTION_KEY`
 * (64 hex chars / 32 bytes), falling back via HKDF-SHA256 on `BETTER_AUTH_SECRET`
 * when dedicated env configuration is not yet set.
 */

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'integrations-vault' })

const VERSION = 'v1'
let cachedKey: Buffer | null = null
let warned = false

function loadKey(): Buffer {
  if (cachedKey) return cachedKey
  const explicit = process.env.INTEGRATIONS_ENCRYPTION_KEY?.trim()
  if (explicit) {
    if (!/^[0-9a-f]{64}$/i.test(explicit)) {
      throw new Error(
        'INTEGRATIONS_ENCRYPTION_KEY must be 32 bytes as 64 hex characters (openssl rand -hex 32)'
      )
    }
    cachedKey = Buffer.from(explicit, 'hex')
    return cachedKey
  }
  const authSecret = process.env.BETTER_AUTH_SECRET || process.env.CRON_SECRET
  if (!authSecret) {
    throw new Error(
      'Set INTEGRATIONS_ENCRYPTION_KEY (openssl rand -hex 32) before connecting integrations'
    )
  }
  if (!warned) {
    warned = true
    log.warn('INTEGRATIONS_ENCRYPTION_KEY is not set; deriving vault key from BETTER_AUTH_SECRET.')
  }
  cachedKey = Buffer.from(hkdfSync('sha256', authSecret, 'wrms-pro', 'integrations-vault', 32))
  return cachedKey
}

/** Reset cached key in tests when mutating process.env. */
export function resetVaultKeyForTests(): void {
  cachedKey = null
  warned = false
}

export function sealCredentials(value: Record<string, unknown>): string {
  const key = loadKey()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8')
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return [
    VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.')
}

export function openCredentials(sealed: string | null | undefined): Record<string, unknown> {
  if (!sealed) return {}
  return openSealed(sealed, loadKey)
}

export function openSealed(sealed: string, keyOf: () => Buffer): Record<string, unknown> {
  const [version, ivB64, tagB64, dataB64] = sealed.split('.')
  if (version !== VERSION || !ivB64 || !tagB64 || !dataB64) {
    throw new Error('Unrecognised credential format')
  }
  const decipher = createDecipheriv('aes-256-gcm', keyOf(), Buffer.from(ivB64, 'base64url'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'))
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ])
  return JSON.parse(plaintext.toString('utf8')) as Record<string, unknown>
}
