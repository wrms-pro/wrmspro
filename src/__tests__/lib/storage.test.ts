/**
 * Exercised against a real temporary directory, not a mock.
 *
 * The whole value of this layer is that the local driver behaves exactly as
 * the twelve routes did when they called fs directly. A mocked fs would assert
 * that we call the functions we call, which proves nothing about that.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  deleteStoredFile,
  getStorage,
  LocalStorageDriver,
  parseStorageUrl,
  setStorage,
  StorageError,
  storageUrl,
} from '@/lib/storage'

let root: string
let storage: LocalStorageDriver

const KEY = { organizationId: 'org-1', category: 'vehicles', filename: 'a1b2c3.png' }
const BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'WRMS Pro-storage-'))
  storage = new LocalStorageDriver(root)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
  setStorage(undefined)
})

describe('LocalStorageDriver', () => {
  it('round-trips an object', async () => {
    await storage.put(KEY, BYTES)
    const stored = await storage.get(KEY)
    expect(stored?.bytes).toEqual(BYTES)
    expect(stored?.size).toBe(BYTES.byteLength)
  })

  it('writes to the layout existing installations already have', async () => {
    // data/uploads/<orgId>/<category>/<filename>. Changing this would strand
    // every existing deployment's files.
    await storage.put(KEY, BYTES)
    const onDisk = await readFile(path.join(root, 'org-1', 'vehicles', 'a1b2c3.png'))
    expect(new Uint8Array(onDisk)).toEqual(BYTES)
  })

  it('creates the tenant and category directories on first write', async () => {
    await storage.put({ ...KEY, organizationId: 'brand-new-org' }, BYTES)
    expect(await storage.get({ ...KEY, organizationId: 'brand-new-org' })).not.toBeNull()
  })

  it('returns null for a missing object rather than throwing', async () => {
    // Missing is an expected outcome, not a fault: a deleted attachment is a
    // 404, not a 500.
    expect(await storage.get(KEY)).toBeNull()
    expect(await storage.stat(KEY)).toBeNull()
  })

  it('reports size and modification time', async () => {
    await storage.put(KEY, BYTES)
    const meta = await storage.stat(KEY)
    expect(meta?.size).toBe(BYTES.byteLength)
    expect(meta?.modifiedAt).toBeInstanceOf(Date)
  })

  it('overwrites in place', async () => {
    await storage.put(KEY, BYTES)
    const replacement = new Uint8Array([9, 9, 9])
    await storage.put(KEY, replacement)
    expect((await storage.get(KEY))?.bytes).toEqual(replacement)
  })

  it('deletes, and treats deleting something already gone as success', async () => {
    await storage.put(KEY, BYTES)
    await storage.delete(KEY)
    expect(await storage.get(KEY)).toBeNull()
    // Idempotent: cleanup paths should not have to check first.
    await expect(storage.delete(KEY)).resolves.toBeUndefined()
  })

  describe('getStream', () => {
    /** Read a web stream to the end, which is what the response does. */
    async function collect(body: ReadableStream<Uint8Array>): Promise<Uint8Array> {
      const chunks: Uint8Array[] = []
      const reader = body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
      }
      const total = chunks.reduce((n, c) => n + c.byteLength, 0)
      const out = new Uint8Array(total)
      let at = 0
      for (const c of chunks) {
        out.set(c, at)
        at += c.byteLength
      }
      return out
    }

    it('streams the whole object when no range is asked for', async () => {
      await storage.put(KEY, BYTES)

      const stream = await storage.getStream(KEY)

      expect(stream).not.toBeNull()
      expect(stream?.start).toBe(0)
      expect(stream?.end).toBe(BYTES.byteLength - 1)
      expect(stream?.totalSize).toBe(BYTES.byteLength)
      expect(await collect(stream!.body)).toEqual(BYTES)
    })

    it('streams one range, and reports the whole size beside it', async () => {
      // `Content-Range: bytes 2-4/7` needs both the slice bounds and the total,
      // so a caller that had to stat separately would read the length twice.
      await storage.put(KEY, BYTES)

      const stream = await storage.getStream(KEY, { start: 2, end: 4 })

      expect(stream?.start).toBe(2)
      expect(stream?.end).toBe(4)
      expect(stream?.totalSize).toBe(BYTES.byteLength)
      expect(await collect(stream!.body)).toEqual(BYTES.slice(2, 5))
    })

    it('clamps an end past the last byte rather than failing', async () => {
      // `bytes=2-` arrives as an end of Number.MAX_SAFE_INTEGER. Passing that
      // to createReadStream unclamped is an empty read, not the rest of the
      // file.
      await storage.put(KEY, BYTES)

      const stream = await storage.getStream(KEY, { start: 2, end: Number.MAX_SAFE_INTEGER })

      expect(stream?.end).toBe(BYTES.byteLength - 1)
      expect(await collect(stream!.body)).toEqual(BYTES.slice(2))
    })

    it('is null for a missing object, before any headers could be sent', async () => {
      // The length has to be known before the response starts, so a missing
      // file must fail here rather than mid-stream.
      expect(await storage.getStream(KEY)).toBeNull()
    })

    it('refuses a key that escapes the root, like every other operation', async () => {
      await expect(
        storage.getStream({ ...KEY, filename: '../../../etc/passwd' })
      ).rejects.toBeInstanceOf(StorageError)
    })

    it('describes an empty object as having no bytes, not one', async () => {
      await storage.put(KEY, new Uint8Array())

      const stream = await storage.getStream(KEY)

      expect(stream?.totalSize).toBe(0)
      // start 0, end -1: the range is empty and says so, rather than claiming
      // a byte zero that is not there.
      expect(stream?.end).toBe(-1)
      expect(await collect(stream!.body)).toEqual(new Uint8Array())
    })
  })

  it('has no signed URL, so callers fall back to the authenticated route', async () => {
    expect(await storage.signedUrl(KEY, 300)).toBeNull()
  })

  describe('keys cannot escape the storage root', () => {
    it.each([
      ['..', 'traversal in the organisation'],
      ['../..', 'deeper traversal'],
      ['org-1/../../..', 'traversal after a valid prefix'],
    ])('rejects %s (%s)', async (organizationId) => {
      await expect(storage.put({ ...KEY, organizationId }, BYTES)).rejects.toThrow(StorageError)
    })

    it('rejects traversal in the filename', async () => {
      await expect(storage.put({ ...KEY, filename: '../../../etc/passwd' }, BYTES)).rejects.toThrow(
        StorageError
      )
    })

    it('rejects traversal in the category', async () => {
      await expect(storage.get({ ...KEY, category: '../../..' })).rejects.toThrow(StorageError)
    })

    it('does not read a file that exists outside the root', async () => {
      const secret = path.join(root, '..', `escape-probe-${process.pid}.txt`)
      await writeFile(secret, 'secret')
      try {
        await expect(
          storage.get({ organizationId: '..', category: '.', filename: path.basename(secret) })
        ).rejects.toThrow(StorageError)
      } finally {
        await rm(secret, { force: true })
      }
    })
  })

  describe('tenant separation', () => {
    it('keeps identical filenames in different organisations apart', async () => {
      const a = { ...KEY, organizationId: 'org-a' }
      const b = { ...KEY, organizationId: 'org-b' }
      await storage.put(a, new Uint8Array([1]))
      await storage.put(b, new Uint8Array([2]))
      expect((await storage.get(a))?.bytes).toEqual(new Uint8Array([1]))
      expect((await storage.get(b))?.bytes).toEqual(new Uint8Array([2]))
    })

    it('does not let one tenant delete another tenant object', async () => {
      const a = { ...KEY, organizationId: 'org-a' }
      await storage.put(a, BYTES)
      await storage.delete({ ...KEY, organizationId: 'org-b' })
      expect(await storage.get(a)).not.toBeNull()
    })
  })
})

describe('getStorage', () => {
  it('defaults to local, because that is what every installation runs', () => {
    delete process.env.STORAGE_DRIVER
    expect(getStorage().name).toBe('local')
  })

  it('refuses an unimplemented driver rather than silently using local', () => {
    // A deployment that asked for object storage and quietly got local disk
    // would look healthy and lose files on the next container replacement.
    //
    // The driver named here has to be one that genuinely is not implemented.
    // This used to say 's3', from when S3 was the unimplemented case; now that
    // it exists, that spelling reached the S3 constructor and threw about a
    // missing bucket instead -- a passing-looking failure for the wrong
    // reason, and no longer a test of the fallthrough at all.
    setStorage(undefined)
    process.env.STORAGE_DRIVER = 'gcs'
    expect(() => getStorage()).toThrow(/not implemented/)
    delete process.env.STORAGE_DRIVER
  })

  it('refuses S3 that is configured without a bucket', () => {
    // The other half of the same worry: a driver that exists but was handed
    // nothing to write to must fail at construction, not at the first upload.
    setStorage(undefined)
    process.env.STORAGE_DRIVER = 's3'
    const bucket = process.env.S3_BUCKET_NAME
    delete process.env.S3_BUCKET_NAME
    expect(() => getStorage()).toThrow(/S3_BUCKET_NAME/)
    if (bucket !== undefined) process.env.S3_BUCKET_NAME = bucket
    delete process.env.STORAGE_DRIVER
  })
})

describe('storageUrl', () => {
  it('matches the route that serves what put() wrote', () => {
    expect(storageUrl(KEY)).toBe('/api/protected/files/org-1/vehicles/a1b2c3.png')
  })
})

describe('parseStorageUrl', () => {
  it('recovers the key from a stored URL', () => {
    expect(parseStorageUrl('/api/protected/files/org-1/vehicles/a1b2c3.png')).toEqual(KEY)
  })

  it('accepts the pre-restructure URL still present in older rows', () => {
    expect(parseStorageUrl('/api/files/org-1/vehicles/a1b2c3.png')).toEqual(KEY)
  })

  it('round-trips with storageUrl', () => {
    expect(parseStorageUrl(storageUrl(KEY))).toEqual(KEY)
  })

  it('returns null for the legacy per-category URL, which has no tenant', () => {
    // /uploads/<category>/<file> predates per-tenant directories, so it cannot
    // be expressed as a key. Callers fall back to resolveUploadPath.
    expect(parseStorageUrl('/uploads/vehicles/a1b2c3.png')).toBeNull()
  })

  it.each([
    null,
    undefined,
    '',
    'not a url',
    '/api/protected/files/only-two/parts',
  ])('returns null for %s', (url) => {
    expect(parseStorageUrl(url as string)).toBeNull()
  })

  it('refuses traversal segments at the parsing boundary', () => {
    expect(parseStorageUrl('/api/protected/files/../../etc/passwd')).toBeNull()
    expect(parseStorageUrl('/api/protected/files/org-1/../passwd')).toBeNull()
  })
})

describe('deleteStoredFile', () => {
  // Against the real driver and a real directory. The whole point is that the
  // file is gone afterwards, which a mocked unlink cannot tell you.
  it('deletes through the driver when the URL carries an organisation', async () => {
    setStorage(storage)
    await storage.put(KEY, BYTES)

    await deleteStoredFile(storageUrl(KEY))

    expect(await storage.get(KEY), 'the object should be gone').toBeNull()
  })

  it('succeeds on an object that is already gone', async () => {
    setStorage(storage)
    // Idempotent, like the driver: deleting twice is not an error.
    await expect(deleteStoredFile(storageUrl(KEY))).resolves.toBeUndefined()
  })

  it('does nothing when there is no URL', async () => {
    setStorage(storage)
    await expect(deleteStoredFile(null)).resolves.toBeUndefined()
    await expect(deleteStoredFile(undefined)).resolves.toBeUndefined()
    await expect(deleteStoredFile('')).resolves.toBeUndefined()
  })

  it('falls back to the filesystem for a legacy path with no organisation', async () => {
    // /uploads/<category>/<file> cannot be expressed as a key. If this branch
    // quietly did nothing, every legacy attachment would survive an erasure
    // request while the code reported success.
    setStorage(storage)
    const legacyDir = path.join(process.cwd(), 'public', 'uploads', 'legacy')
    const legacyFile = path.join(legacyDir, 'old.png')
    await mkdir(legacyDir, { recursive: true })
    await writeFile(legacyFile, BYTES)

    try {
      await deleteStoredFile('/uploads/legacy/old.png')
      await expect(readFile(legacyFile)).rejects.toThrow()
    } finally {
      await rm(path.join(process.cwd(), 'public', 'uploads'), { recursive: true, force: true })
    }
  })

  it('does not throw when a legacy file is already gone', async () => {
    setStorage(storage)
    await expect(deleteStoredFile('/uploads/legacy/missing.png')).resolves.toBeUndefined()
  })
})
