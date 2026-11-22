import { describe, expect, it } from 'vitest'
import {
  COMMON_DTC_CODES,
  decodeGenericDtc,
  searchDtcDictionary,
} from '@/features/fault-codes/Lib/dtcDictionary'
import {
  lookupFaultCodeSchema,
  attachFaultCodeSchema,
} from '@/features/fault-codes/Schema/faultCodeSchema'

describe('DTC Fault Code Dictionary', () => {
  it('contains expected standard SAE OBD-II codes', () => {
    expect(COMMON_DTC_CODES.length).toBeGreaterThan(20)
    const p300 = COMMON_DTC_CODES.find((c) => c.code === 'P0300')
    expect(p300).toBeDefined()
    expect(p300?.system).toBe('Powertrain')
    expect(p300?.subsystem).toContain('Ignition')
    expect(p300?.severity).toBe('critical')
  })

  it('performs exact code lookup', () => {
    const res = searchDtcDictionary('P0171')
    expect(res.length).toBe(1)
    expect(res[0].code).toBe('P0171')
    expect(res[0].title).toContain('System Too Lean')
    expect(res[0].causes.length).toBeGreaterThan(0)
    expect(res[0].symptoms.length).toBeGreaterThan(0)
  })

  it('performs case-insensitive and trimmed lookup', () => {
    const res = searchDtcDictionary('  p0420  ')
    expect(res.length).toBe(1)
    expect(res[0].code).toBe('P0420')
    expect(res[0].title).toContain('Catalyst System Efficiency')
  })

  it('searches by keyword across descriptions and causes', () => {
    const res = searchDtcDictionary('misfire')
    expect(res.length).toBeGreaterThan(0)
    const codes = res.map((r) => r.code)
    expect(codes).toContain('P0300')
  })

  it('searches for chassis and network codes', () => {
    const abs = searchDtcDictionary('C0035')
    expect(abs.length).toBe(1)
    expect(abs[0].system).toBe('Chassis')

    const can = searchDtcDictionary('U0100')
    expect(can.length).toBe(1)
    expect(can[0].system).toBe('Network')
    expect(can[0].title).toContain('Lost Communication')
  })

  it('decodes arbitrary valid SAE OBD-II codes structurally', () => {
    const decoded = decodeGenericDtc('P0899')
    expect(decoded.code).toBe('P0899')
    expect(decoded.system).toBe('Powertrain')
    expect(decoded.subsystem).toContain('Transmission')

    const body = decodeGenericDtc('B0199')
    expect(body.code).toBe('B0199')
    expect(body.system).toBe('Body')

    const net = decodeGenericDtc('U0299')
    expect(net.code).toBe('U0299')
    expect(net.system).toBe('Network')
  })

  it('validates DTC code formats strictly via Zod schema', () => {
    expect(lookupFaultCodeSchema.safeParse({ code: 'P0300' }).success).toBe(true)
    expect(lookupFaultCodeSchema.safeParse({ code: 'p0171' }).success).toBe(true)
    expect(lookupFaultCodeSchema.safeParse({ code: 'C0035' }).success).toBe(true)
    expect(lookupFaultCodeSchema.safeParse({ code: 'B0001' }).success).toBe(true)
    expect(lookupFaultCodeSchema.safeParse({ code: 'U0100' }).success).toBe(true)

    // Invalid codes:
    expect(lookupFaultCodeSchema.safeParse({ code: 'INVALID' }).success).toBe(false)
    expect(lookupFaultCodeSchema.safeParse({ code: 'X0100' }).success).toBe(false)
    expect(lookupFaultCodeSchema.safeParse({ code: 'P01' }).success).toBe(false)
    expect(lookupFaultCodeSchema.safeParse({ code: 'P00000' }).success).toBe(false)
  })

  it('validates attach fault code schema', () => {
    const valid = attachFaultCodeSchema.safeParse({
      vehicleId: 'veh-123',
      faultCode: 'P0300',
      description: 'Engine misfiring under heavy acceleration',
      faultStatus: 'stored',
      severity: 'urgent',
    })
    expect(valid.success).toBe(true)

    const invalid = attachFaultCodeSchema.safeParse({
      vehicleId: '',
      faultCode: 'NOT_A_CODE',
      description: '',
    })
    expect(invalid.success).toBe(false)
  })
})
