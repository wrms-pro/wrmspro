/**
 * Public vehicle registries: parsing is tested against payloads captured
 * from the live NHTSA vPIC and RDW Open Data APIs (2026-09-26), so the field
 * names here are the real ones.
 */
import { describe, expect, it } from 'vitest'
import {
  normaliseDutchPlate,
  normaliseVin,
  parseNhtsa,
  parseRdw,
  titleCase,
} from '@/features/vehicles/Lib/vehicleRegistry'

const NHTSA_HONDA = {
  Results: [
    {
      Make: 'HONDA',
      Model: 'Accord',
      ModelYear: '2003',
      FuelTypePrimary: 'Gasoline',
      DisplacementL: '2.998832712',
      ErrorCode: '0',
      ErrorText: '0 - VIN decoded clean. Check Digit (9th position) is correct',
    },
  ],
}

const RDW_TOYOTA = [
  {
    kenteken: '16RSL9',
    merk: 'TOYOTA',
    handelsbenaming: 'TOYOTA AURIS',
    datum_eerste_toelating: '20110721',
    eerste_kleur: 'BLAUW',
    cilinderinhoud: '1798',
  },
]

describe('NHTSA vPIC', () => {
  it('turns a decoded VIN into the form fields', () => {
    expect(parseNhtsa(NHTSA_HONDA, '1HGCM82633A004352')).toEqual({
      vin: '1HGCM82633A004352',
      make: 'Honda',
      model: 'Accord',
      year: 2003,
      engineSize: '3.0L',
      fuelType: 'gasoline',
    })
  })

  it('reports nothing found rather than an empty vehicle', () => {
    expect(parseNhtsa({ Results: [{ Make: '', Model: '', ModelYear: '' }] }, 'X')).toBeNull()
    expect(parseNhtsa({}, 'X')).toBeNull()
  })

  it('only accepts a well-formed VIN', () => {
    expect(normaliseVin(' 1hgcm82633a004352 ')).toBe('1HGCM82633A004352')
    expect(normaliseVin('1HGCM82633A00435')).toBeNull() // 16 characters
    expect(normaliseVin('1HGCM82633A00435O')).toBeNull() // O is not in the VIN alphabet
  })
})

describe('RDW Open Data', () => {
  it('turns a Dutch registration into the form fields', () => {
    expect(parseRdw(RDW_TOYOTA, '16RSL9')).toEqual({
      licensePlate: '16RSL9',
      make: 'Toyota',
      model: 'Auris',
      year: 2011,
      color: 'Blue',
      engineSize: '1.8L',
    })
  })

  it('reports nothing found for an unknown plate', () => {
    expect(parseRdw([], '00XXX0')).toBeNull()
  })

  it('normalises a plate typed with dashes or spaces', () => {
    expect(normaliseDutchPlate('16-rsl-9')).toBe('16RSL9')
    expect(normaliseDutchPlate('X')).toBeNull()
  })
})

describe('titleCase', () => {
  it('keeps short all-caps makes as acronyms', () => {
    expect(titleCase('MERCEDES-BENZ')).toBe('Mercedes-benz')
    expect(titleCase('BMW')).toBe('BMW')
    expect(titleCase('TOYOTA')).toBe('Toyota')
  })
})
