/**
 * The bundled fonts are still the ones the licence inventory describes.
 *
 * `docs/legal/third-party-software.md` states these are Roboto 3.015 under
 * OFL-1.1, and that claim is what the release gate hangs on. It was resolved by
 * reading the TrueType `name` table -- a font file carries its own copyright,
 * version and licence URL, which an earlier revision of that document said it
 * did not.
 *
 * Swapping a font binary is a two-second change that silently invalidates a
 * legal document. This reads the table again on every run, so it cannot go
 * quietly stale: if the fonts change, the inventory has to be revisited.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const FONTS = [
  'public/fonts/Roboto-Regular.ttf',
  'public/fonts/Roboto-Bold.ttf',
  'src/assets/fonts/Roboto-Regular.ttf',
  'src/assets/fonts/Roboto-Bold.ttf',
]

/** name IDs from the TrueType spec. */
const COPYRIGHT = 0
const VERSION = 5
const LICENCE_URL = 14

/** Read the `name` table. Enough of the format to reach the strings, no more. */
function fontNames(relativePath: string): Map<number, string> {
  const data = readFileSync(join(process.cwd(), relativePath))
  const tableCount = data.readUInt16BE(4)

  let nameTable = -1
  for (let i = 0; i < tableCount; i++) {
    const record = 12 + i * 16
    if (data.toString('latin1', record, record + 4) === 'name') {
      nameTable = data.readUInt32BE(record + 8)
      break
    }
  }
  if (nameTable === -1) throw new Error(`${relativePath} has no name table`)

  const count = data.readUInt16BE(nameTable + 2)
  const stringOffset = data.readUInt16BE(nameTable + 4)
  const names = new Map<number, string>()

  for (let i = 0; i < count; i++) {
    const record = nameTable + 6 + i * 12
    const platformId = data.readUInt16BE(record)
    const nameId = data.readUInt16BE(record + 6)
    const length = data.readUInt16BE(record + 8)
    const offset = data.readUInt16BE(record + 10)
    const start = nameTable + stringOffset + offset
    const slice = data.subarray(start, start + length)
    // Platform 3 (Windows) stores UTF-16BE; platform 1 (Mac) is single-byte.
    const decoded = platformId === 3 ? swapUtf16(slice) : slice.toString('latin1')
    if (!names.has(nameId)) names.set(nameId, decoded.trim())
  }
  return names
}

/** Node has no utf16be decoder; the byte pairs come in reversed. */
function swapUtf16(buffer: Buffer): string {
  const swapped = Buffer.from(buffer)
  swapped.swap16()
  return swapped.toString('utf16le')
}

describe.each(FONTS)('%s', (font) => {
  const names = fontNames(font)

  it('is the Roboto release the licence inventory names', () => {
    expect(
      names.get(VERSION),
      'the bundled font changed version -- revisit docs/legal/third-party-software.md'
    ).toContain('3.015')
  })

  it('still points at the Open Font License', () => {
    // Roboto has shipped under Apache-2.0 in the past, and the two carry
    // different notice requirements. A swap back would change the obligation.
    expect(
      names.get(LICENCE_URL),
      'the licence URL changed -- the inventory says OFL-1.1'
    ).toContain('openfontlicense.org')
  })

  it('carries the copyright line the inventory quotes', () => {
    expect(names.get(COPYRIGHT)).toContain('The Roboto Project Authors')
  })
})

describe('the licence inventory', () => {
  const inventory = readFileSync(
    join(process.cwd(), 'docs/legal/third-party-software.md'),
    'utf8'
  )

  it('records the version actually bundled', () => {
    expect(inventory).toContain('3.015')
  })

  it('records the licence actually declared', () => {
    expect(inventory).toContain('OFL-1.1')
  })
})
