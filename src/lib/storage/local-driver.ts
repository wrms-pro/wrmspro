import { createReadStream } from 'node:fs'
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { resolveWithinDir } from '../safe-path'
import {
  type ByteRange,
  type ObjectMetadata,
  StorageError,
  type StorageDriver,
  type SignedUrlResponseHeaders,
  type StorageKey,
  type StoredObject,
  type StoredStream,
} from './types'

/**
 * Local filesystem driver: exactly what the routes did before, behind the
 * interface.
 *
 * Layout is unchanged -- `data/uploads/<orgId>/<category>/<filename>` -- so
 * existing installations keep working with no data migration. This is the
 * behaviour-preserving half of the change; the interface is the part that
 * makes the S3 half possible later.
 *
 * Suitable for a single instance. It is the reason the application cannot be
 * scaled horizontally today, which is stated here rather than discovered in
 * production.
 */
export class LocalStorageDriver implements StorageDriver {
  readonly name = 'local'

  private readonly root: string

  constructor(root?: string) {
    this.root = root ?? path.join(process.cwd(), 'data', 'uploads')
  }

  /**
   * Absolute path for a key, refusing anything that escapes the root.
   *
   * Each segment is resolved through resolveWithinDir rather than trusted.
   * Filenames are generated and organisation ids come from the session, so
   * neither should be hostile -- but "should not be" is not a control, and
   * this is the layer where a traversal would become a read of the server's
   * filesystem.
   */
  private resolve(key: StorageKey): string {
    const relative = path.join(key.organizationId, key.category, key.filename)
    const resolved = resolveWithinDir(this.root, relative)
    if (!resolved) {
      throw new StorageError('Refusing a storage key that escapes the root', { key })
    }
    return resolved
  }

  async put(key: StorageKey, bytes: Uint8Array, _contentType?: string): Promise<void> {
    const target = this.resolve(key)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, bytes)
  }

  async get(key: StorageKey): Promise<StoredObject | null> {
    const target = this.resolve(key)
    try {
      const bytes = new Uint8Array(await readFile(target))
      return { bytes, size: bytes.byteLength }
    } catch (error) {
      if (isNotFound(error)) return null
      throw new StorageError('Could not read stored object', { key, cause: error })
    }
  }

  /**
   * `createReadStream` rather than `readFile`, so a 500MB video is served in
   * 64KB pieces instead of arriving on the heap in one.
   *
   * The size is read first, and deliberately: a `Content-Length` or
   * `Content-Range` has to be accurate before the first byte goes out, and the
   * stream itself cannot say how long it is. It also means a missing file is a
   * clean null here rather than an error surfacing mid-response, after the
   * headers have already been sent.
   */
  async getStream(key: StorageKey, range?: ByteRange): Promise<StoredStream | null> {
    const target = this.resolve(key)

    const info = await this.stat(key)
    if (!info) return null

    // An empty file has no byte 0 to serve. `end` below it keeps the arithmetic
    // honest: the range is empty, and 0 - 1 = -1 says so rather than pretending
    // there is one byte.
    const start = range ? range.start : 0
    const end = range ? Math.min(range.end, info.size - 1) : info.size - 1

    // An empty object has no byte zero, so `end` is -1 and there is nothing to
    // open. `createReadStream` throws RangeError on a negative end rather than
    // yielding nothing, which would be a crash serving a zero-byte file --
    // reachable from a truncated write, and a poor way to find out.
    if (end < start) {
      return { body: emptyStream(), start, end, totalSize: info.size }
    }

    const stream = createReadStream(target, { start, end })

    return {
      // Node's stream, adapted once here rather than at the route. `toWeb`
      // gives a ReadableStream a Response can take directly, which is what
      // keeps the route from touching Buffers at all.
      body: Readable.toWeb(stream) as ReadableStream<Uint8Array>,
      start,
      end,
      totalSize: info.size,
    }
  }

  async stat(key: StorageKey): Promise<ObjectMetadata | null> {
    const target = this.resolve(key)
    try {
      const info = await stat(target)
      return { size: info.size, modifiedAt: info.mtime }
    } catch (error) {
      if (isNotFound(error)) return null
      throw new StorageError('Could not stat stored object', { key, cause: error })
    }
  }

  async delete(key: StorageKey): Promise<void> {
    const target = this.resolve(key)
    try {
      await unlink(target)
    } catch (error) {
      // Already gone is the outcome the caller wanted.
      if (isNotFound(error)) return
      throw new StorageError('Could not delete stored object', { key, cause: error })
    }
  }

  /**
   * Local disk cannot hand out a URL a browser can fetch directly, so callers
   * fall back to the authenticated serving route. That fallback is the path
   * every caller uses today.
   */
  async signedUrl(
    _key: StorageKey,
    _expiresInSeconds: number,
    _response?: SignedUrlResponseHeaders
  ): Promise<string | null> {
    return null
  }
}

function emptyStream(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.close()
    },
  })
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'ENOENT'
  )
}
