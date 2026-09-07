import { LocalStorageDriver } from './local-driver'
import { S3StorageDriver } from './s3-driver'
import type { StorageDriver, StorageKey } from './types'
import { readFile, unlink } from 'node:fs/promises'
import { resolveUploadPath } from '@/lib/resolve-upload-path'

export { LocalStorageDriver } from './local-driver'
export { StorageError } from './types'
export type { ObjectMetadata, StorageDriver, StorageKey, StoredObject } from './types'

/**
 * The storage driver this deployment uses.
 *
 * Local disk is the default because it is what every existing installation
 * runs, and changing that silently would strand their files. Selecting S3 is
 * an explicit `STORAGE_DRIVER=s3`.
 *
 * **S3 driver: not implemented.** It needs `@aws-sdk/client-s3` (not currently
 * a dependency) and an AWS account to test against, so writing it blind would
 * produce code nobody has run. What it needs to satisfy is the StorageDriver
 * interface plus:
 *
 *   - keys laid out as `<orgId>/<category>/<filename>`, matching local, so an
 *     existing `data/uploads` tree can be copied up unchanged;
 *   - `signedUrl` returning a genuine presigned GET, which is the point of
 *     moving -- it takes file serving off the application entirely;
 *   - bucket policy denying public access, since authorisation stays with the
 *     application, not the bucket.
 *
 * Until then this throws rather than silently falling back to local: a
 * deployment that asked for S3 and got local disk would look fine and lose
 * files on the next container replacement.
 */
let cached: StorageDriver | undefined

export function getStorage(): StorageDriver {
  if (cached) return cached

  const configured = process.env.STORAGE_DRIVER?.toLowerCase() ?? 'local'

  if (configured === 'local') {
    cached = new LocalStorageDriver()
    return cached
  }

  if (configured === 's3') {
    cached = new S3StorageDriver(
      process.env.S3_BUCKET_NAME || '',
      process.env.S3_REGION || 'us-east-1'
    )
    return cached
  }

  throw new Error(
    `STORAGE_DRIVER=${configured} is not implemented. Only "local" and "s3" are available.`
  )
}

/** Test seam. Passing undefined restores environment-based selection. */
export function setStorage(driver: StorageDriver | undefined): void {
  cached = driver
}

/**
 * The application URL a stored object is served from.
 *
 * Kept beside the driver because the two have to agree: this is the route that
 * reads back what `put` wrote. When a driver can issue presigned URLs, callers
 * should prefer `signedUrl` and fall back to this.
 */
export function storageUrl(key: StorageKey): string {
  return `/api/protected/files/${key.organizationId}/${key.category}/${key.filename}`
}

/**
 * Recover the key from a URL previously stored in the database.
 *
 * Needed because deletes start from whatever URL was saved, not from a key.
 * Doing that through the driver is what keeps deletion working when storage
 * moves off local disk -- `unlink(resolveUploadPath(url))` is a filesystem
 * call and would silently stop deleting anything under S3, quietly
 * accumulating orphaned objects.
 *
 * Returns null for the legacy `/uploads/<category>/<file>` form, which predates
 * per-tenant directories and carries no organisation id. Those cannot be
 * expressed as a key, so callers fall back to resolveUploadPath for them.
 */
export function parseStorageUrl(url: string | null | undefined): StorageKey | null {
  if (!url) return null

  // Both the current path and the pre-restructure one that is still in older rows.
  const match = url.match(/^\/api\/(?:protected\/)?files\/([^/]+)\/([^/]+)\/([^/?#]+)$/)
  if (!match) return null

  const [, organizationId, category, filename] = match
  // A traversal segment here would be rejected by the driver anyway; refusing
  // to build the key at all keeps the failure at the parsing boundary.
  if ([organizationId, category, filename].some((part) => part === '.' || part === '..')) {
    return null
  }
  return { organizationId, category, filename }
}

/**
 * Delete a stored object given the URL that was saved for it.
 *
 * Deletion starts from a URL in a database column, not from a key, so this
 * lives beside the driver rather than on it. It was written out by hand at
 * fourteen call sites as `unlink(resolveUploadPath(url))` -- a filesystem call
 * that will keep returning success under an S3 driver while deleting nothing,
 * quietly accumulating orphaned objects. One of those call sites is the
 * organisation-erasure path, where "the delete silently did nothing" is not a
 * tidiness problem.
 *
 * Legacy `/uploads/<category>/<file>` URLs predate per-tenant directories and
 * carry no organisation id, so they cannot be expressed as a key and still go
 * to the filesystem. That is the same split the upload routes make.
 *
 * Idempotent, matching `StorageDriver.delete`: an object that is already gone
 * is a success. Anything else -- a permission error, a failing bucket -- is
 * raised, because a delete that cannot happen should not report that it did.
 */
export async function deleteStoredFile(url: string | null | undefined): Promise<void> {
  if (!url) return

  const key = parseStorageUrl(url)
  if (key) {
    await getStorage().delete(key)
    return
  }

  try {
    await unlink(resolveUploadPath(url))
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error
  }
}

/**
 * Read a stored object given the URL that was saved for it.
 *
 * The read counterpart of {@link deleteStoredFile}, and the same split: through
 * the driver when the URL carries an organisation, off the filesystem for
 * legacy `/uploads/<category>/<file>` paths that cannot be expressed as a key.
 *
 * Null for an object that is not there, matching `StorageDriver.get` -- callers
 * embedding an attachment in a PDF treat a missing file as "list it by name
 * instead", not as a failed document. Any other fault is raised.
 */
export async function readStoredFile(url: string | null | undefined): Promise<Buffer | null> {
  if (!url) return null

  const key = parseStorageUrl(url)
  if (key) {
    const object = await getStorage().get(key)
    return object ? Buffer.from(object.bytes) : null
  }

  try {
    return await readFile(resolveUploadPath(url))
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return null
    throw error
  }
}
