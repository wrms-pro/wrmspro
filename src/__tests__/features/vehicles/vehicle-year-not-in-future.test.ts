/**
 * A vehicle's year may be this year or earlier, never later (tester report,
 * 2nd round, issue 11).
 */
import { describe, expect, it } from 'vitest'
import { createVehicleSchema, updateVehicleSchema } from '@/features/vehicles/Schema/vehicleSchema'

const base = { make: 'Toyota', model: 'Hilux' }
const thisYear = new Date().getFullYear()

describe('vehicle year', () => {
  it('accepts the current year and earlier', () => {
    expect(createVehicleSchema.safeParse({ ...base, year: thisYear }).success).toBe(true)
    expect(createVehicleSchema.safeParse({ ...base, year: 1998 }).success).toBe(true)
  })

  it('refuses a future year on create and on update', () => {
    expect(createVehicleSchema.safeParse({ ...base, year: thisYear + 1 }).success).toBe(false)
    expect(updateVehicleSchema.safeParse({ id: 'v1', year: thisYear + 1 }).success).toBe(false)
  })

  it('refuses a fractional year', () => {
    expect(createVehicleSchema.safeParse({ ...base, year: 2020.5 }).success).toBe(false)
  })
})
