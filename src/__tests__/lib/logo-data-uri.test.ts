/**
 * Against a real temporary directory and the real local driver, for the same
 * reason as storage.test.ts: the point of this function is that the logo still
 * appears in an invoice, which a mocked fs cannot tell you.
 *
 * This existed three times -- in the email actions and in both invoice PDF
 * builders -- character-identical, and none of the three was tested.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadLogoDataUri } from '@/lib/logo-data-uri'
import { LocalStorageDriver, setStorage, storageUrl } from '@/lib/storage'

let root: string
let storage: LocalStorageDriver

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10])

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'torqvoice-logo-'))
  storage = new LocalStorageDriver(root)
  setStorage(storage)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
  setStorage(undefined)
})

function logoKey(filename: string) {
  return { organizationId: 'org-1', category: 'logos', filename }
}

describe('loadLogoDataUri', () => {
  it('inlines a stored logo through the storage driver', async () => {
    const key = logoKey('abc123.png')
    await storage.put(key, PNG_BYTES)

    const uri = await loadLogoDataUri(storageUrl(key))

    expect(uri, 'a configured logo must reach the document').toBe(
      `data:image/png;base64,${Buffer.from(PNG_BYTES).toString('base64')}`
    )
  })

  it.each([
    ['jpg', 'image/jpeg'],
    ['jpeg', 'image/jpeg'],
    ['webp', 'image/webp'],
    ['png', 'image/png'],
  ])('serves a .%s logo as %s', async (extension, mime) => {
    const key = logoKey(`abc123.${extension}`)
    await storage.put(key, PNG_BYTES)

    expect(await loadLogoDataUri(storageUrl(key))).toContain(`data:${mime};base64,`)
  })

  it('falls back to png for an extension it does not know', async () => {
    const key = logoKey('abc123.heic')
    await storage.put(key, PNG_BYTES)

    expect(await loadLogoDataUri(storageUrl(key))).toContain('data:image/png;base64,')
  })

  it('returns nothing when no logo is configured', async () => {
    expect(await loadLogoDataUri(undefined)).toBeUndefined()
    expect(await loadLogoDataUri(null)).toBeUndefined()
    expect(await loadLogoDataUri('')).toBeUndefined()
  })

  it('returns nothing when the logo is configured but gone', async () => {
    // The invoice still has to go out. Missing artwork is not a failed invoice.
    const uri = await loadLogoDataUri(storageUrl(logoKey('never-written.png')))
    expect(uri).toBeUndefined()
  })

  describe('a legacy path, which carries no organisation id', () => {
    // /uploads/<category>/<file> predates per-tenant directories, so it cannot
    // be expressed as a storage key and has to come off the filesystem. Worth
    // a real file: if this branch quietly returned undefined instead, every
    // workshop still on an old logo would lose it from their invoices and
    // nothing would say so.
    const legacyUrl = '/uploads/logos/legacy-fixture.png'
    const legacyDir = path.join(process.cwd(), 'public', 'uploads', 'logos')

    beforeEach(async () => {
      await mkdir(legacyDir, { recursive: true })
      await writeFile(path.join(process.cwd(), 'public', legacyUrl), PNG_BYTES)
    })

    afterEach(async () => {
      await rm(path.join(process.cwd(), 'public', 'uploads'), { recursive: true, force: true })
    })

    it('reads it off disk rather than through the driver', async () => {
      expect(await loadLogoDataUri(legacyUrl)).toBe(
        `data:image/png;base64,${Buffer.from(PNG_BYTES).toString('base64')}`
      )
    })

    it('returns nothing when the legacy file is gone', async () => {
      expect(await loadLogoDataUri('/uploads/logos/not-here.png')).toBeUndefined()
    })
  })
})
