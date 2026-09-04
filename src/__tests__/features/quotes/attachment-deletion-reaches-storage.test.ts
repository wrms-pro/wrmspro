/**
 * Deleting an attachment actually removes the file.
 *
 * Fourteen call sites deleted stored objects with
 * `unlink(resolveUploadPath(url))` -- a filesystem call that will keep
 * returning success under an S3 driver while removing nothing. They now go
 * through `deleteStoredFile`, and this holds one of them to the end of that
 * chain: a real object, in a real directory, gone afterwards.
 *
 * The existing coverage of these actions is all denial-shaped -- "an ordinary
 * member is refused", "deleteMany was not called" -- which is sound but says
 * nothing about whether the delete works when it is allowed to run.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    quoteAttachment: { findFirst: vi.fn(), delete: vi.fn() },
    // Every action here runs inside a tenant transaction now.
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { deleteQuoteAttachment } from '@/features/quotes/Actions/deleteQuoteAttachment'
import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { LocalStorageDriver, setStorage, storageUrl } from '@/lib/storage'

const ORG = 'org-1'
const KEY = { organizationId: ORG, category: 'quotes', filename: 'a1b2c3.pdf' }
const BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46])

let root: string
let storage: LocalStorageDriver

beforeEach(async () => {
  vi.clearAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  root = await mkdtemp(path.join(tmpdir(), 'WRMS Pro-quote-attachment-'))
  storage = new LocalStorageDriver(root)
  setStorage(storage)

  vi.mocked(getCachedSession).mockResolvedValue({ user: { id: 'user-1' } } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    userId: 'user-1',
    organizationId: ORG,
    role: 'owner',
    roleId: null,
  } as never)
  vi.mocked(db.user.findUnique).mockResolvedValue({ id: 'user-1', isSuperAdmin: false } as never)
  vi.mocked(db.quoteAttachment.findFirst).mockResolvedValue({
    id: 'att-1',
    fileUrl: storageUrl(KEY),
    quote: { id: 'quote-1' },
  } as never)
  vi.mocked(db.quoteAttachment.delete).mockResolvedValue({ id: 'att-1' } as never)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
  setStorage(undefined)
})

describe('deleteQuoteAttachment', () => {
  it('removes the stored file, not just the database row', async () => {
    await storage.put(KEY, BYTES)
    expect(await storage.get(KEY), 'fixture should exist before the delete').not.toBeNull()

    const result = await deleteQuoteAttachment('att-1')

    expect(result.success).toBe(true)
    expect(await storage.get(KEY), 'the file must be gone, not merely unreferenced').toBeNull()
  })

  it('still removes the row when the file was already gone', async () => {
    // Nothing was put. A missing object is not a reason to leave a dangling
    // attachment row behind.
    const result = await deleteQuoteAttachment('att-1')

    expect(result.success).toBe(true)
    expect(db.quoteAttachment.delete).toHaveBeenCalledWith({ where: { id: 'att-1' } })
  })

  it('scopes the lookup to the caller organisation', async () => {
    await deleteQuoteAttachment('att-1')

    expect(vi.mocked(db.quoteAttachment.findFirst)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ quote: { organizationId: ORG } }),
      })
    )
  })
})
