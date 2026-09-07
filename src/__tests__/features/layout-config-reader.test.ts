/**
 * A broken layout setting costs a workshop its column order, not its invoice.
 *
 * Six places parsed `AppSetting.value` bare. It is a free-text key/value table,
 * so the value is whatever last wrote it -- a backup restore, the Invoice Ninja
 * importer, a half-finished write, somebody in psql. Two of those six render a
 * page a customer is looking at, with no login: the workshop's own share link
 * would return 500 for everyone until the row was found and fixed by hand.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const warn = vi.fn()
vi.mock('@/lib/logger', () => ({
  logger: { child: () => ({ warn: (...args: unknown[]) => warn(...args) }) },
}))

const { readLayoutConfig } = await import('@/features/settings/Lib/readLayoutConfig')

describe('readLayoutConfig', () => {
  beforeEach(() => warn.mockClear())

  it('reads a stored layout', () => {
    const stored = JSON.stringify({ sections: [{ id: 'header', visible: true }] })

    expect(readLayoutConfig(stored)).toEqual({ sections: [{ id: 'header', visible: true }] })
  })

  it('falls back when there is nothing stored', () => {
    expect(readLayoutConfig(undefined)).toEqual({})
    expect(readLayoutConfig(null)).toEqual({})
    expect(readLayoutConfig('')).toEqual({})
  })

  it('does not log when there is simply nothing stored', () => {
    // The common case by far. A warning here would be noise on every render
    // for every workshop that never customised its layout.
    readLayoutConfig(undefined)

    expect(warn).not.toHaveBeenCalled()
  })

  it('falls back instead of throwing on malformed JSON', () => {
    expect(readLayoutConfig('{"sections": [')).toEqual({})
    expect(warn).toHaveBeenCalled()
  })

  it.each([
    ['null', 'null'],
    ['an array', '[]'],
    ['a number', '7'],
    ['a string', '"header"'],
  ])('rejects valid JSON that is %s', (_label, stored) => {
    // Each of these parses. Spreading any of them into mergeWithDefaults
    // produces a layout that breaks further downstream, where the cause is no
    // longer visible.
    expect(readLayoutConfig(stored)).toEqual({})
    expect(warn).toHaveBeenCalled()
  })

  it('names the setting it could not read', () => {
    readLayoutConfig('not json', 'quote.layoutConfig')

    expect(warn).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ settingKey: 'quote.layoutConfig' })
    )
  })
})

describe('the call sites', () => {
  /**
   * Source-level, because each lives in a page or route that would need most
   * of an application mocked to render. The property is that none of them
   * parses the setting itself.
   */
  const SITES = [
    'app/(public)/share/invoice/[orgId]/[token]/page.tsx',
    'app/(public)/share/quote/[orgId]/[token]/page.tsx',
    'app/api/protected/quotes/[id]/pdf/route.ts',
    'app/api/protected/services/[id]/pdf/route.ts',
    'app/api/public/share/quote/[orgId]/[token]/pdf/route.ts',
    'features/invoices/Pdf/buildInvoicePdfBuffer.ts',
    'features/settings/Actions/invoiceLayoutActions.ts',
  ]

  it.each(SITES)('%s reads the layout through the guard', async (file) => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const source = readFileSync(join(process.cwd(), 'src', file), 'utf8')

    expect(
      /readLayoutConfig\(/.test(source),
      `${file} does not use the guarded reader`
    ).toBe(true)
    expect(
      /JSON\.parse\([^)]*layoutConfig/i.test(source),
      `${file} still parses the layout setting itself, so a malformed value throws`
    ).toBe(false)
  })
})
