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
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Both directories are redistribution: one is served, one is embedded in PDFs. */
const FONT_DIRS = ['public/fonts', 'src/assets/fonts']

/**
 * Discovered, not listed. A fixed list only ever covers the fonts someone
 * remembered to add to it, and the failure it misses -- a new typeface
 * bundled with no licence recorded -- is the one that matters.
 */
function bundledFonts(): string[] {
  const found: string[] = []
  for (const dir of FONT_DIRS) {
    const full = join(process.cwd(), dir)
    if (!existsSync(full)) continue
    for (const entry of readdirSync(full)) {
      if (/[.](ttf|otf|woff2?)$/i.test(entry)) found.push(`${dir}/${entry}`)
    }
  }
  return found.sort()
}

const FONTS = bundledFonts()
const NOTICE_PATH = 'public/fonts/OFL-NOTICE.md'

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

describe('the bundled set', () => {
  it('found the fonts', () => {
    // Vacuity guard: a renamed directory would otherwise report a clean sweep
    // over nothing at all.
    expect(FONTS.length, 'no font files were discovered').toBeGreaterThanOrEqual(4)
  })
})

describe('the notice shipped beside the fonts', () => {
  const notice = readFileSync(join(process.cwd(), NOTICE_PATH), 'utf8')

  it.each(FONTS)('accounts for %s', (font) => {
    expect(
      notice.includes(font),
      `${font} ships with the application but ${NOTICE_PATH} does not mention it`
    ).toBe(true)
  })

  it('quotes the copyright the binaries declare', () => {
    for (const font of FONTS) {
      const declared = fontNames(font).get(COPYRIGHT)
      expect(declared, `${font} declares no copyright`).toBeTruthy()
      expect(
        notice.includes(declared as string),
        `${NOTICE_PATH} does not carry the copyright line ${font} declares`
      ).toBe(true)
    }
  })

  it('says the licence text is still outstanding, until it is not', () => {
    // The obligation OFL actually imposes is that the text travels with the
    // font. It is not here yet, so the notice has to say so plainly rather
    // than let the table of versions read as if the paperwork were done.
    const licenceText = join(process.cwd(), 'public/fonts/OFL.txt')
    if (existsSync(licenceText)) {
      const text = readFileSync(licenceText, 'utf8')
      expect(
        text,
        'public/fonts/OFL.txt is not the SIL Open Font License'
      ).toContain('SIL OPEN FONT LICENSE')
      expect(text.length, 'the licence text is truncated').toBeGreaterThan(3000)
    } else {
      expect(
        /release blocker/i.test(notice),
        'the licence text is absent, so the notice must record it as outstanding'
      ).toBe(true)
    }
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
