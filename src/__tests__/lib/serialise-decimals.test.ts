/**
 * The server/client boundary for money.
 *
 * A Prisma `Decimal` cannot be handed to a client component: React rejects
 * anything that is not a plain object, at runtime, with "Only plain objects can
 * be passed to Client Components". So this is not tidying -- without it the
 * page throws.
 *
 * The cases that matter are the ones where a blunt deep-map would be wrong:
 * a `Date` must survive as a `Date`, and a class instance that is not a Decimal
 * must not be flattened into a bag of fields.
 */
import { Decimal } from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { serialiseDecimals } from '@/lib/serialise-decimals'

describe('serialiseDecimals', () => {
  it('turns a decimal into the number it represents', () => {
    expect(serialiseDecimals(new Decimal('93421.6200'))).toBe(93421.62)
  })

  it('reaches decimals nested in records and arrays', () => {
    const record = {
      id: 'svc_1',
      totalAmount: new Decimal('140.40'),
      partItems: [{ total: new Decimal('26.10'), quantity: new Decimal('3') }],
    }

    expect(serialiseDecimals(record)).toEqual({
      id: 'svc_1',
      totalAmount: 140.4,
      partItems: [{ total: 26.1, quantity: 3 }],
    })
  })

  it('leaves a Date a Date', () => {
    // decimal.js and Date both answer to `typeof x === 'object'`. Turning a
    // date into a number would be a change of meaning, not of formatting, and
    // React serialises dates itself.
    const serviceDate = new Date('2026-08-31T09:00:00.000Z')
    const out = serialiseDecimals({ serviceDate, cost: new Decimal('10') })

    expect(out.serviceDate).toBeInstanceOf(Date)
    expect(out.serviceDate.getTime()).toBe(serviceDate.getTime())
    expect(out.cost).toBe(10)
  })

  it('does not flatten a class instance that is not a decimal', () => {
    // Anything with behaviour keeps it. A deep-map that walked every object
    // would quietly turn such a value into a plain bag of fields, and the
    // failure would show up as a missing method somewhere else entirely.
    class Reference {
      constructor(readonly value: string) {}
      label() {
        return `#${this.value}`
      }
    }
    const out = serialiseDecimals({ reference: new Reference('42') })

    expect(out.reference).toBeInstanceOf(Reference)
    expect(out.reference.label()).toBe('#42')
  })

  it('passes through the values that need no help', () => {
    expect(serialiseDecimals(null)).toBeNull()
    expect(serialiseDecimals(undefined)).toBeUndefined()
    expect(serialiseDecimals({ invoiceNumber: null, title: 'Brake job', paid: true })).toEqual({
      invoiceNumber: null,
      title: 'Brake job',
      paid: true,
    })
  })

  it('keeps the value, not just the shape, for a sub-cent price', () => {
    // Scale 4 exists because oil is priced per millilitre. Rounding at this
    // boundary would round the number the customer is shown.
    expect(serialiseDecimals(new Decimal('0.0125'))).toBe(0.0125)
  })
})
