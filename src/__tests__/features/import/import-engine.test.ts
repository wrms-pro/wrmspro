import { describe, it, expect } from 'vitest'
import { parseCsv } from '@/features/import/Lib/csvParser'
import {
  guessColumnMapping,
  validateRow,
  ENTITY_FIELDS,
} from '@/features/import/Lib/importEngine'

describe('Spreadsheet CSV Parser', () => {
  it('parses standard comma-delimited CSV with header row', () => {
    const csv = `Name,Email,Phone\nJohn Doe,john@example.com,0412345678\nJane Smith,jane@example.com,0498765432`
    const parsed = parseCsv(csv)

    expect(parsed.headers).toEqual(['Name', 'Email', 'Phone'])
    expect(parsed.totalRows).toBe(2)
    expect(parsed.rows[0]).toEqual({
      Name: 'John Doe',
      Email: 'john@example.com',
      Phone: '0412345678',
    })
  })

  it('handles semicolon-delimited CSV correctly', () => {
    const csv = `Make;Model;Year;Rego\nToyota;Hilux;2021;1ABC234\nFord;Ranger;2022;2XYZ567`
    const parsed = parseCsv(csv)

    expect(parsed.headers).toEqual(['Make', 'Model', 'Year', 'Rego'])
    expect(parsed.totalRows).toBe(2)
    expect(parsed.rows[0].Make).toBe('Toyota')
    expect(parsed.rows[1].Model).toBe('Ranger')
  })

  it('handles quoted fields with commas inside', () => {
    const csv = `Name,Address,Phone\n"Acme Corp, Pty Ltd","123 Queen St, Brisbane",0730000000`
    const parsed = parseCsv(csv)

    expect(parsed.totalRows).toBe(1)
    expect(parsed.rows[0].Name).toBe('Acme Corp, Pty Ltd')
    expect(parsed.rows[0].Address).toBe('123 Queen St, Brisbane')
  })
})

describe('Spreadsheet Import Engine Mapping & Validation', () => {
  it('guesses customer column mappings accurately from Australian headers', () => {
    const headers = ['Full Name', 'Customer Email', 'Mobile Phone', 'Street Address', 'Postcode']
    const mapping = guessColumnMapping(headers, 'customers')

    expect(mapping['Full Name']).toBe('name')
    expect(mapping['Customer Email']).toBe('email')
    expect(mapping['Mobile Phone']).toBe('phone')
    expect(mapping['Street Address']).toBe('address')
    expect(mapping['Postcode']).toBe('postcode')
  })

  it('guesses vehicle column mappings including Australian Rego and Odometer synonyms', () => {
    const headers = ['Vehicle Make', 'Model', 'Rego Plate', 'Odo (km)', 'Year', 'VIN Number']
    const mapping = guessColumnMapping(headers, 'vehicles')

    expect(mapping['Vehicle Make']).toBe('make')
    expect(mapping['Model']).toBe('model')
    expect(mapping['Rego Plate']).toBe('licensePlate')
    expect(mapping['Odo (km)']).toBe('mileage')
    expect(mapping['Year']).toBe('year')
    expect(mapping['VIN Number']).toBe('vin')
  })

  it('validates customer row with required name', () => {
    const rawRow = {
      'Full Name': 'Alice Cooper',
      Email: 'alice@example.com',
      Phone: '0411222333',
    }
    const mapping = {
      'Full Name': 'name',
      Email: 'email',
      Phone: 'phone',
    }

    const res = validateRow(rawRow, mapping, 'customers', 1)
    expect(res.valid).toBe(true)
    expect(res.errors).toHaveLength(0)
    expect(res.data.name).toBe('Alice Cooper')
  })

  it('flags error if required customer name is missing', () => {
    const rawRow = {
      'Full Name': '',
      Email: 'alice@example.com',
    }
    const mapping = {
      'Full Name': 'name',
      Email: 'email',
    }

    const res = validateRow(rawRow, mapping, 'customers', 2)
    expect(res.valid).toBe(false)
    expect(res.errors).toContain('Missing required field: name')
  })

  it('validates vehicle row and parses numerical year and mileage', () => {
    const rawRow = {
      Make: 'Toyota',
      Model: 'Corolla',
      Year: '2020',
      Rego: 'ABC-123',
      Odometer: '45,200 km',
    }
    const mapping = {
      Make: 'make',
      Model: 'model',
      Year: 'year',
      Rego: 'licensePlate',
      Odometer: 'mileage',
    }

    const res = validateRow(rawRow, mapping, 'vehicles', 1)
    expect(res.valid).toBe(true)
    expect(res.data.make).toBe('Toyota')
    expect(res.data.year).toBe(2020)
    expect(res.data.mileage).toBe(45200)
  })

  it('flags invalid vehicle year', () => {
    const rawRow = {
      Make: 'Toyota',
      Model: 'Corolla',
      Year: '1850', // Too old
    }
    const mapping = {
      Make: 'make',
      Model: 'model',
      Year: 'year',
    }

    const res = validateRow(rawRow, mapping, 'vehicles', 1)
    expect(res.valid).toBe(false)
    expect(res.errors.some((e) => e.includes('Invalid vehicle year'))).toBe(true)
  })

  it('validates inventory part with cost and selling price parsing', () => {
    const rawRow = {
      Part: 'Oil Filter Z9',
      SKU: 'OF-Z9-VAL',
      Cost: '$12.50',
      Retail: '$24.99',
      Stock: '15',
    }
    const mapping = {
      Part: 'name',
      SKU: 'partNumber',
      Cost: 'cost',
      Retail: 'unitPrice',
      Stock: 'quantity',
    }

    const res = validateRow(rawRow, mapping, 'inventory', 1)
    expect(res.valid).toBe(true)
    expect(res.data.name).toBe('Oil Filter Z9')
    expect(res.data.cost).toBe(12.5)
    expect(res.data.unitPrice).toBe(24.99)
    expect(res.data.quantity).toBe(15)
  })
})
