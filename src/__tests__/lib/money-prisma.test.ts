/**
 * Converting between Prisma's Decimal and Money.
 *
 * Written before the schema changes, because the obvious conversion is wrong
 * and the wrong version fails on values nobody thinks to try.
 *
 * decimal.js renders exponential notation outside roughly 1e-7 .. 1e21, and
 * `Money.fromString` rejects it. So `Money.fromString(d.toString())` -- the
 * line anyone would reach for -- throws on a value the database is perfectly
 * happy to hold. These tests use real decimal.js instances, the same library
 * Prisma's Decimal is built on, rather than a stand-in that would not reproduce
 * the formatting.
 */
import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { Money } from '@/lib/money'
import {
  columnFromMoney,
  moneyFromColumn,
  moneyFromNullableColumn,
  nullableColumnFromMoney,
} from '@/lib/money-prisma'

describe('moneyFromColumn', () => {
  it('reads an ordinary amount', () => {
    expect(moneyFromColumn(new Decimal('1234.56')).toString(2)).toBe('1234.56')
  })

  it('keeps all four stored decimal places', () => {
    // Scale 4 is the point: unit prices are genuinely sub-cent.
    expect(moneyFromColumn(new Decimal('0.0125')).toString(4)).toBe('0.0125')
  })

  it('reads a negative amount', () => {
    expect(moneyFromColumn(new Decimal('-99.99')).toString(2)).toBe('-99.99')
  })

  it('reads zero, including negative zero', () => {
    expect(moneyFromColumn(new Decimal('0')).toString(2)).toBe('0.00')
    expect(moneyFromColumn(new Decimal('-0')).toString(2)).toBe('0.00')
  })

  describe('values decimal.js renders in exponential notation', () => {
    // The reason this module exists. Money.fromString(d.toString()) throws on
    // both of these; toFixed(4) renders them plainly.
    it('handles a very large amount', () => {
      expect(new Decimal('1e21').toString()).toBe('1e+21')
      expect(() => Money.fromString(new Decimal('1e21').toString())).toThrow()
      expect(moneyFromColumn(new Decimal('1e21')).toString(0)).toBe('1000000000000000000000')
    })

    it('handles a very small amount', () => {
      expect(new Decimal('1e-7').toString()).toBe('1e-7')
      expect(() => Money.fromString(new Decimal('1e-7').toString())).toThrow()
      // Below scale 4, so it resolves to zero -- which is all the column holds.
      expect(moneyFromColumn(new Decimal('1e-7')).toString(4)).toBe('0.0000')
    })
  })

  it('rounds half-up below scale 4, matching the stated policy', () => {
    expect(moneyFromColumn(new Decimal('0.00005')).toString(4)).toBe('0.0001')
  })

  it('reads the full width DECIMAL(19,4) allows', () => {
    // 15 integer digits and 4 decimals is the column's limit.
    const widest = '999999999999999.9999'
    expect(moneyFromColumn(new Decimal(widest)).toString(4)).toBe(widest)
  })

  describe('the legacy Float columns, which still return numbers', () => {
    // Call sites can convert before the schema does, and work either side.
    it('accepts a number', () => {
      expect(moneyFromColumn(19.99).toString(2)).toBe('19.99')
    })

    it('does not carry the float’s representation error through', () => {
      // 0.1 + 0.2 is 0.30000000000000004 as a double.
      expect(moneyFromColumn(0.1 + 0.2).toString(4)).toBe('0.3000')
    })

    it('refuses a non-finite number rather than storing nonsense', () => {
      expect(() => moneyFromColumn(Number.NaN)).toThrow()
      expect(() => moneyFromColumn(Number.POSITIVE_INFINITY)).toThrow()
    })
  })

  it('accepts a decimal string', () => {
    expect(moneyFromColumn('42.4200').toString(2)).toBe('42.42')
  })
})

describe('moneyFromNullableColumn', () => {
  it('passes null and undefined through', () => {
    expect(moneyFromNullableColumn(null)).toBeNull()
    expect(moneyFromNullableColumn(undefined)).toBeNull()
  })

  it('converts anything else', () => {
    expect(moneyFromNullableColumn(new Decimal('5.5'))?.toString(2)).toBe('5.50')
  })

  it('does not treat zero as absent', () => {
    // `!value` would. A stored 0.00 is a real amount.
    expect(moneyFromNullableColumn(new Decimal('0'))?.toString(2)).toBe('0.00')
    expect(moneyFromNullableColumn(0)?.toString(2)).toBe('0.00')
  })
})

describe('columnFromMoney', () => {
  it('writes a string, not a number', () => {
    // Going through number would reintroduce binary rounding at the last step,
    // which is where it would be hardest to notice.
    expect(typeof columnFromMoney(Money.fromString('19.99'))).toBe('string')
  })

  it('writes all four decimal places', () => {
    expect(columnFromMoney(Money.fromString('19.99'))).toBe('19.9900')
    expect(columnFromMoney(Money.fromString('0.0125'))).toBe('0.0125')
  })

  it('writes negatives and zero', () => {
    expect(columnFromMoney(Money.fromString('-3.5'))).toBe('-3.5000')
    expect(columnFromMoney(Money.zero())).toBe('0.0000')
  })

  it('round-trips through a Decimal unchanged', () => {
    for (const value of ['0.0001', '19.9950', '-1234.5678', '999999999999999.9999']) {
      const there = columnFromMoney(moneyFromColumn(new Decimal(value)))
      expect(there).toBe(value)
    }
  })
})

describe('nullableColumnFromMoney', () => {
  it('passes null and undefined through', () => {
    expect(nullableColumnFromMoney(null)).toBeNull()
    expect(nullableColumnFromMoney(undefined)).toBeNull()
  })

  it('writes zero rather than null', () => {
    expect(nullableColumnFromMoney(Money.zero())).toBe('0.0000')
  })
})
