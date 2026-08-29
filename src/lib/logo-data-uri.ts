/**
 * The workshop logo, inlined for documents that cannot fetch it.
 *
 * Invoice PDFs and outgoing email both have to carry the image in the
 * document itself -- a PDF has no network, and an email client will not
 * authenticate against the app to load a logo. This existed three times, once
 * per consumer, character-identical each time.
 *
 * Reads through the storage driver for keys that can be expressed as one, so
 * the logo keeps appearing when storage moves off local disk. Legacy
 * `/uploads/<category>/<file>` paths predate per-tenant directories and carry
 * no organisation id, so they fall back to the filesystem -- the same split
 * the upload routes make.
 */
import { readFile } from 'node:fs/promises'
import { logger } from '@/lib/logger'
import { resolveUploadPath } from '@/lib/resolve-upload-path'
import { getStorage, parseStorageUrl } from '@/lib/storage'

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
}

export async function loadLogoDataUri(
  logoPath: string | null | undefined
): Promise<string | undefined> {
  if (!logoPath) return undefined

  try {
    const key = parseStorageUrl(logoPath)
    const bytes = key
      ? (await getStorage().get(key))?.bytes
      : await readFile(resolveUploadPath(logoPath))

    if (!bytes) {
      logger.warn('workshop logo is configured but missing from storage', { logoPath })
      return undefined
    }

    const extension = logoPath.split('.').pop()?.toLowerCase() ?? ''
    const mime = MIME_BY_EXTENSION[extension] ?? 'image/png'
    return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
  } catch (error) {
    // A missing or unreadable logo must not stop an invoice going out, but it
    // should not vanish either: the workshop configured one and is not getting
    // it, and nothing else in the request would say so.
    logger.warn('could not inline the workshop logo', {
      logoPath,
      error: error instanceof Error ? error.message : String(error),
    })
    return undefined
  }
}
