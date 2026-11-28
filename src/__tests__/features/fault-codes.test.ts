import { describe, it, expect } from 'vitest'
import {
  COMMON_DTC_CODES,
  decodeGenericDtc,
  searchDtcDictionary,
  RECENT_DTC_STORAGE_KEY,
} from '@/features/fault-codes/Lib/dtcDictionary'

describe('Phase 4: OBD-II Diagnostic Trouble Code (DTC) Directory Parity', () => {
  describe('SAE J2012 / ISO Coverage Across All 4 Systems', () => {
    it('contains diagnostic trouble codes in Powertrain (P0/P2), Chassis (C0), Body (B0), and Network (U0)', () => {
      const pCodes = COMMON_DTC_CODES.filter((c) => c.system === 'Powertrain')
      const cCodes = COMMON_DTC_CODES.filter((c) => c.system === 'Chassis')
      const bCodes = COMMON_DTC_CODES.filter((c) => c.system === 'Body')
      const uCodes = COMMON_DTC_CODES.filter((c) => c.system === 'Network')

      expect(pCodes.length).toBeGreaterThan(15)
      expect(cCodes.length).toBeGreaterThan(2)
      expect(bCodes.length).toBeGreaterThan(2)
      expect(uCodes.length).toBeGreaterThan(3)

      // Verify specific essential generic codes
      const codes = COMMON_DTC_CODES.map((c) => c.code)
      expect(codes).toContain('P0300') // Random misfire
      expect(codes).toContain('P0420') // Catalyst efficiency
      expect(codes).toContain('P2002') // DPF efficiency
      expect(codes).toContain('C0035') // Wheel speed
      expect(codes).toContain('B0010') // Airbag squib
      expect(codes).toContain('U0100') // Lost comms ECM
    })

    it('enforces structured diagnostic detail on every DTC dictionary entry', () => {
      for (const entry of COMMON_DTC_CODES) {
        expect(entry.code).toMatch(/^[PCBU][0-3][0-9A-F]{3}$/)
        expect(entry.title.length).toBeGreaterThan(3)
        expect(entry.description.length).toBeGreaterThan(10)
        expect(entry.symptoms.length).toBeGreaterThan(0)
        expect(entry.causes.length).toBeGreaterThan(0)
        expect(['low', 'medium', 'high', 'critical']).toContain(entry.severity)
      }
    })
  })

  describe('Deduplication Guarantee ("A fault code that was found no longer has two")', () => {
    it('has zero duplicate codes in the bundle dictionary', () => {
      const codeList = COMMON_DTC_CODES.map((c) => c.code.toUpperCase())
      const uniqueCodes = new Set(codeList)
      expect(codeList.length).toBe(uniqueCodes.size)
    })

    it('never returns duplicate codes from keyword or wildcard searches', () => {
      const searchQueries = ['sensor', 'misfire', 'circuit', 'P0', 'U0', 'lean', 'communication']
      for (const query of searchQueries) {
        const results = searchDtcDictionary(query, 50)
        const codes = results.map((r) => r.code.toUpperCase())
        const unique = new Set(codes)
        expect(codes.length).toBe(unique.size)
      }
    })
  })

  describe('Structural Generic Decoding for Unlisted SAE Codes', () => {
    it('correctly decodes any valid SAE J2012 code using standard prefix and digit taxonomy', () => {
      const customP = decodeGenericDtc('P0999')
      expect(customP.code).toBe('P0999')
      expect(customP.system).toBe('Powertrain')
      expect(customP.subsystem).toContain('Powertrain')

      const customC = decodeGenericDtc('C0888')
      expect(customC.code).toBe('C0888')
      expect(customC.system).toBe('Chassis')
      expect(customC.subsystem).toContain('Braking')

      const customB = decodeGenericDtc('B0777')
      expect(customB.code).toBe('B0777')
      expect(customB.system).toBe('Body')
      expect(customB.subsystem).toContain('Airbags')

      const customU = decodeGenericDtc('U0666')
      expect(customU.code).toBe('U0666')
      expect(customU.system).toBe('Network')
      expect(customU.subsystem).toContain('CAN Bus')
    })
  })

  describe('Clean-Room Branding Compliance', () => {
    it('uses WRMS Pro branded local storage key with zero reference branding', () => {
      expect(RECENT_DTC_STORAGE_KEY).toBe('wrmspro.faultCodes.recent')
      expect(RECENT_DTC_STORAGE_KEY.toLowerCase()).not.toContain('torq')
    })
  })
})
