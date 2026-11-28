import { describe, expect, it } from 'vitest'
import {
  createEquipmentSchema,
  updateEquipmentSchema,
} from '@/features/equipment/Schema/equipmentSchema'

describe('Equipment Register Schema', () => {
  it('validates a complete valid equipment payload', () => {
    const valid = createEquipmentSchema.safeParse({
      name: 'Rotary 2-Post Hoist 4.5T',
      serialNumber: 'SN-98234-HOIST',
      modelNumber: 'SPOA10-TA',
      manufacturer: 'Rotary Lift',
      status: 'active',
      serviceDueAt: '2027-06-30T00:00:00.000Z',
      lastServicedAt: '2026-06-30T00:00:00.000Z',
      notes: 'Annual safety inspection and hydraulic fluid flush completed.',
    })

    expect(valid.success).toBe(true)
    if (valid.success) {
      expect(valid.data.name).toBe('Rotary 2-Post Hoist 4.5T')
      expect(valid.data.status).toBe('active')
      expect(valid.data.serviceDueAt).toBeInstanceOf(Date)
      expect(valid.data.lastServicedAt).toBeInstanceOf(Date)
    }
  })

  it('defaults status to active if omitted', () => {
    const valid = createEquipmentSchema.safeParse({
      name: 'Snap-on MODIS Diagnostic Scanner',
    })

    expect(valid.success).toBe(true)
    if (valid.success) {
      expect(valid.data.status).toBe('active')
      expect(valid.data.serviceDueAt).toBeNull()
      expect(valid.data.serialNumber).toBeUndefined()
    }
  })

  it('rejects missing or empty equipment name', () => {
    expect(createEquipmentSchema.safeParse({ name: '' }).success).toBe(false)
    expect(createEquipmentSchema.safeParse({ name: '   ' }).success).toBe(false)
    expect(createEquipmentSchema.safeParse({}).success).toBe(false)
  })

  it('rejects invalid equipment status', () => {
    expect(
      createEquipmentSchema.safeParse({
        name: 'Brake Lathe',
        status: 'broken',
      }).success
    ).toBe(false)
  })

  it('validates partial update equipment schema requiring id', () => {
    const valid = updateEquipmentSchema.safeParse({
      id: 'eq-123',
      status: 'maintenance',
      notes: 'Hydraulic seal replacement required.',
    })
    expect(valid.success).toBe(true)

    const invalid = updateEquipmentSchema.safeParse({
      status: 'retired',
    })
    expect(invalid.success).toBe(false)
  })
})
