/**
 * Named tax components on top of the one-rate tax system.
 *
 *  - the combined rate is an exact sum, and becomes the default rate;
 *  - a document names its components only when its stored rate is their
 *    combined rate -- an older document keeps its plain label;
 *  - malformed stored data degrades to "no components", never to a crash on a
 *    PDF render;
 *  - saving validates on the server and writes the default rate with it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({ getCachedSession: vi.fn(), getCachedMembership: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn(), logAuditAfterResponse: vi.fn() }))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    appSetting: { upsert: vi.fn(), deleteMany: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import {
  combinedRate,
  parseTaxComponents,
  serialiseTaxComponents,
  taxLineName,
  validateTaxComponents,
} from '@/lib/tax-components'
import { saveTaxComponents } from '@/features/settings/Actions/taxComponentsActions'

const GST_PST = [
  { name: 'GST', rate: 5, registrationNumber: '123456789RT0001' },
  { name: 'PST', rate: 7 },
]

describe('combined rate', () => {
  it('adds rates exactly, where floating point would not', () => {
    expect(0.1 + 0.2).not.toBe(0.3)
    expect(
      combinedRate([
        { name: 'A', rate: 0.1 },
        { name: 'B', rate: 0.2 },
      ])
    ).toBe(0.3)
    expect(combinedRate(GST_PST)).toBe(12)
    expect(combinedRate([])).toBe(0)
  })
})

describe('validation', () => {
  it('accepts a normal breakdown', () => {
    expect(validateTaxComponents(GST_PST)).toBeNull()
  })

  it('refuses blank names, duplicates, out-of-range and too many', () => {
    expect(validateTaxComponents([{ name: ' ', rate: 5 }])).toMatch(/needs a name/)
    expect(
      validateTaxComponents([
        { name: 'GST', rate: 5 },
        { name: 'gst', rate: 1 },
      ])
    ).toMatch(/listed twice/)
    expect(validateTaxComponents([{ name: 'GST', rate: -1 }])).toMatch(/between 0 and 100/)
    expect(validateTaxComponents([{ name: 'GST', rate: Number.NaN }])).toMatch(/between 0 and 100/)
    expect(
      validateTaxComponents([
        { name: 'A', rate: 60 },
        { name: 'B', rate: 50 },
      ])
    ).toMatch(/over 100%/)
    expect(
      validateTaxComponents(Array.from({ length: 6 }, (_, i) => ({ name: `T${i}`, rate: 1 })))
    ).toMatch(/5 taxes or fewer/)
  })
})

describe('reading the stored setting', () => {
  it('round-trips', () => {
    expect(parseTaxComponents(serialiseTaxComponents(GST_PST))).toEqual(GST_PST)
  })

  it('treats anything malformed as no components', () => {
    for (const raw of [
      null,
      '',
      'not json',
      '{"a":1}',
      '[{"name":"GST"}]',
      '[{"name":"A","rate":999}]',
    ]) {
      expect(parseTaxComponents(raw), String(raw)).toEqual([])
    }
  })
})

describe('the tax line on a document', () => {
  const settings = { taxLabel: 'Sales tax', taxComponents: serialiseTaxComponents(GST_PST) }

  it('names each component, with its registration number, at the combined rate', () => {
    expect(taxLineName(settings, '12')).toBe('GST 5% (ABN 123456789RT0001) + PST 7%')
    expect(taxLineName(settings, 12.0)).toBe('GST 5% (ABN 123456789RT0001) + PST 7%')
  })

  it('keeps the plain label on a document issued at another rate', () => {
    expect(taxLineName(settings, '10')).toBe('Sales tax')
  })

  it('falls back to the renderer default with no label and no components', () => {
    expect(taxLineName({}, '10')).toBeUndefined()
  })

  it('names a single component without repeating its rate', () => {
    expect(
      taxLineName(
        {
          taxComponents: serialiseTaxComponents([
            { name: 'GST', rate: 10, registrationNumber: 'ABN 1' },
          ]),
        },
        '10'
      )
    ).toBe('GST (ABN 1)')
  })
})

describe('saveTaxComponents', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
    vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
      fn(db)) as never)
    vi.mocked(getCachedSession).mockResolvedValue({ user: { id: 'u1' } } as never)
    vi.mocked(getCachedMembership).mockResolvedValue({
      organizationId: 'org-a',
      role: 'owner',
      roleId: null,
      customRole: null,
    } as never)
    vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
  })

  it('stores the components and sets the default rate to their sum', async () => {
    const result = await saveTaxComponents({ components: GST_PST })
    expect(result.data).toEqual({ count: 2, combinedRate: 12 })
    const writes = vi.mocked(db.appSetting.upsert).mock.calls.map((c) => {
      const arg = c[0] as {
        where: { organizationId_key: { organizationId: string; key: string } }
        update: { value: string }
      }
      return [
        arg.where.organizationId_key.organizationId,
        arg.where.organizationId_key.key,
        arg.update.value,
      ]
    })
    expect(writes).toEqual([
      ['org-a', 'workshop.taxComponents', serialiseTaxComponents(GST_PST)],
      ['org-a', 'workshop.defaultTaxRate', '12'],
    ])
  })

  it('refuses an invalid breakdown on the server, writing nothing', async () => {
    const result = await saveTaxComponents({ components: [{ name: 'GST', rate: 150 }] })
    expect(result.success).toBe(false)
    expect(db.appSetting.upsert).not.toHaveBeenCalled()
  })

  it('clears the breakdown and leaves the default rate alone', async () => {
    await saveTaxComponents({ components: [] })
    expect(vi.mocked(db.appSetting.deleteMany).mock.calls[0][0]).toEqual({
      where: { organizationId: 'org-a', key: 'workshop.taxComponents' },
    })
    expect(db.appSetting.upsert).not.toHaveBeenCalled()
  })

  it('prints a GST registration as an ABN and any other tax as Reg', () => {
    const settings = {
      taxComponents: serialiseTaxComponents([
        { name: 'GST', rate: 10, registrationNumber: '51 824 753 556' },
      ]),
    }
    expect(taxLineName(settings, '10')).toBe('GST (ABN 51 824 753 556)')
    const vat = {
      taxComponents: serialiseTaxComponents([
        { name: 'VAT', rate: 20, registrationNumber: 'GB123' },
      ]),
    }
    expect(taxLineName(vat, '20')).toBe('VAT (Reg GB123)')
  })
})
