import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  lookupNhtsa,
  lookupOpenApiAutomotive,
  lookupRegCheck,
  lookupVegvesen,
  normaliseAustralianPlate,
  normaliseDutchPlate,
  normaliseNorwegianPlate,
  normaliseVin,
  parseNhtsa,
  parseOpenApiAutomotive,
  parseRdw,
  parseRegCheckXml,
  parseVegvesen,
  titleCase,
} from '@/features/integrations/Adapters/vehicleRegistryAdapters'
import { lookupRegistry } from '@/features/vehicles/Lib/vehicleRegistry'

describe('Vehicle Registries Integration Adapters', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  // 1. Normalization & Utilities
  describe('normalization and formatting', () => {
    it('normalizes VINs according to ISO 3779', () => {
      expect(normaliseVin('1hgcr2f83ha000000')).toBe('1HGCR2F83HA000000')
      expect(normaliseVin('1HG CR2F83HA 000000')).toBe('1HGCR2F83HA000000')
      // Contains illegal character 'I' or 'O'
      expect(normaliseVin('1HGCR2F83IA000000')).toBeNull()
      // Too short
      expect(normaliseVin('1HGCR2F83HA000')).toBeNull()
    })

    it('normalizes Dutch, Australian and Norwegian plates', () => {
      expect(normaliseDutchPlate('12-ab-34')).toBe('12AB34')
      expect(normaliseDutchPlate('1')).toBeNull()

      expect(normaliseAustralianPlate('nsw-123')).toBe('NSW123')
      expect(normaliseAustralianPlate('c')).toBeNull()

      expect(normaliseNorwegianPlate('EL 12345')).toBe('EL12345')
      expect(normaliseNorwegianPlate(' ')).toBeNull()
    })

    it('formats title casing with acronym preservation', () => {
      expect(titleCase('toyota corolla')).toBe('Toyota Corolla')
      expect(titleCase('BMW 320D')).toBe('BMW 320d')
      expect(titleCase('MERCEDES-BENZ')).toBe('Mercedes-benz')
    })
  })

  // 2. NHTSA vPIC
  describe('NHTSA vPIC Adapter', () => {
    it('parses NHTSA payload into RegistryResult', () => {
      const payload = {
        Results: [
          {
            Make: 'HONDA',
            Model: 'Civic',
            ModelYear: '2020',
            DisplacementL: '1.5',
            FuelTypePrimary: 'Gasoline',
          },
        ],
      }
      const parsed = parseNhtsa(payload, '1HGCR2F83HA000000')
      expect(parsed).toEqual({
        vin: '1HGCR2F83HA000000',
        make: 'Honda',
        model: 'Civic',
        year: 2020,
        engineSize: '1.5L',
        fuelType: 'gasoline',
      })
    })

    it('returns null when NHTSA returns empty results', () => {
      expect(parseNhtsa({ Results: [{}] }, '1HGCR2F83HA000000')).toBeNull()
    })

    it('fetches and parses live/mocked NHTSA API', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          Results: [{ Make: 'FORD', Model: 'F-150', ModelYear: '2021', DisplacementL: '3.5' }],
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const res = await lookupNhtsa('1FTFW1ED4MFA00000')
      expect(res).toMatchObject({
        make: 'Ford',
        model: 'F-150',
        year: 2021,
        engineSize: '3.5L',
      })
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('DecodeVinValues/1FTFW1ED4MFA00000'),
        expect.any(Object)
      )
    })
  })

  // 3. RDW Open Data
  describe('RDW Open Data Adapter', () => {
    it('parses RDW payload with color and displacement', () => {
      const payload = [
        {
          merk: 'VOLKSWAGEN',
          handelsbenaming: 'GOLF',
          datum_eerste_toelating: '20190515',
          eerste_kleur: 'BLAUW',
          cilinderinhoud: '1498',
          vervaldatum_apk: '20250515',
        },
      ]
      const parsed = parseRdw(payload, '12AB34')
      expect(parsed).toEqual({
        licensePlate: '12AB34',
        make: 'Volkswagen',
        model: 'Golf',
        year: 2019,
        color: 'Blue',
        engineSize: '1.5L',
      })
    })

    it('returns null when RDW returns empty array', () => {
      expect(parseRdw([], '12AB34')).toBeNull()
    })
  })

  // 4. RegCheck
  describe('RegCheck Adapter (Australia & New Zealand)', () => {
    it('parses RegCheck XML with embedded vehicleJson', () => {
      const xml = `
        <Vehicle xmlns="http://RegCheck.org.uk/">
          <vehicleJson>{
            "Description": "TOYOTA HILUX SR5",
            "RegistrationYear": "2021",
            "CarMake": { "CurrentTextValue": "TOYOTA" },
            "CarModel": { "CurrentTextValue": "HILUX" },
            "EngineSize": { "CurrentTextValue": "2755 cc" },
            "FuelType": { "CurrentTextValue": "Diesel" },
            "Colour": "WHITE",
            "VehicleIdentificationNumber": "MR0KA3CD001234567"
          }</vehicleJson>
        </Vehicle>
      `
      const result = parseRegCheckXml(xml, 'NSW123')
      expect(result).toEqual({
        licensePlate: 'NSW123',
        make: 'Toyota',
        model: 'HILUX',
        year: 2021,
        engineSize: '2.8L',
        fuelType: 'diesel',
        color: 'White',
        vin: 'MR0KA3CD001234567',
      })
    })

    it('detects and throws when RegCheck returns incorrect username error', () => {
      const xml = '<string xmlns="http://RegCheck.org.uk/">Your username is incorrect</string>'
      expect(() => parseRegCheckXml(xml, 'NSW123')).toThrow(/username is incorrect/)
    })

    it('detects and throws when RegCheck has no credits remaining', () => {
      const xml = '<string xmlns="http://RegCheck.org.uk/">No credits remaining</string>'
      expect(() => parseRegCheckXml(xml, 'NSW123')).toThrow(/insufficient credits/)
    })

    it('calls CheckAustralia operation with State and username', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          `<Vehicle><vehicleJson>{"CarMake":"Mazda","CarModel":"CX-5","RegistrationYear":"2019"}</vehicleJson></Vehicle>`,
      })
      vi.stubGlobal('fetch', mockFetch)

      const result = await lookupRegCheck('QLD999', {
        username: 'testuser',
        country: 'AU',
        state: 'QLD',
      })

      expect(result).toMatchObject({
        make: 'Mazda',
        model: 'CX-5',
        year: 2019,
      })
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining(
          '/CheckAustralia?RegistrationNumber=QLD999&username=testuser&State=QLD'
        ),
        expect.any(Object)
      )
    })
  })

  // 5. Statens vegvesen
  describe('Statens vegvesen Adapter (Norway)', () => {
    it('parses official Norwegian road technical data', () => {
      const payload = {
        kjoretoydataListe: [
          {
            kjoretoyId: { kjennemerke: 'EL12345', understellsnummer: 'WBA12345678901234' },
            forstegangsregistrering: { registrertForstegangNorgeDato: '2022-04-10' },
            godkjenning: {
              tekniskGodkjenning: {
                tekniskeData: {
                  generelt: {
                    merke: [{ merke: 'TESLA' }],
                    handelsbetegnelse: ['MODEL Y'],
                  },
                  motorOgDrivverk: {
                    motor: [
                      {
                        drivstoff: [{ drivstoffKode: { kodeVerdi: '5', kodeNavn: 'Elektrisk' } }],
                      },
                    ],
                  },
                  karosseriOgLasteplan: {
                    rFarge: [{ kodeNavn: 'Svart' }],
                  },
                },
              },
            },
            periodiskKjoretoyKontroll: { kontrollfrist: '2026-04-10' },
          },
        ],
      }

      const result = parseVegvesen(payload, 'EL12345')
      expect(result).toEqual({
        licensePlate: 'EL12345',
        vin: 'WBA12345678901234',
        make: 'Tesla',
        model: 'MODEL Y',
        year: 2022,
        fuelType: 'electric',
        color: 'Svart',
        inspectionDueDate: '2026-04-10',
      })
    })

    it('passes SVV-Authorization header on API call', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          kjoretoydataListe: [
            {
              kjoretoyId: { kjennemerke: 'BT98765' },
              godkjenning: {
                tekniskGodkjenning: {
                  tekniskeData: {
                    generelt: { merke: [{ merke: 'VOLVO' }], handelsbetegnelse: ['XC60'] },
                  },
                },
              },
            },
          ],
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const result = await lookupVegvesen('BT98765', { apiKey: 'secret-key-123' })
      expect(result).toMatchObject({ make: 'Volvo', model: 'XC60' })
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('kjennemerke=BT98765'),
        expect.objectContaining({
          headers: expect.objectContaining({
            'SVV-Authorization': 'Apikey secret-key-123',
          }),
        })
      )
    })
  })

  // 6. OpenAPI Automotive
  describe('OpenAPI Automotive Adapter (European)', () => {
    it('parses European OpenAPI automotive record', () => {
      const payload = {
        success: true,
        data: {
          CarMake: 'PEUGEOT',
          CarModel: '308',
          RegistrationYear: '2018',
          Vin: 'VF3LCB9HPFS000000',
          FuelType: 'Diesel',
          EngineSize: '1560',
          Colour: 'GREY',
        },
      }
      const result = parseOpenApiAutomotive(payload, 'AB123CD')
      expect(result).toEqual({
        licensePlate: 'AB123CD',
        make: 'Peugeot',
        model: '308',
        year: 2018,
        vin: 'VF3LCB9HPFS000000',
        fuelType: 'diesel',
        engineSize: '1.6L',
        color: 'Grey',
      })
    })

    it('calls correct country endpoint with Bearer auth', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { CarMake: 'RENAULT', CarModel: 'CLIO', RegistrationYear: '2020' },
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const result = await lookupOpenApiAutomotive('EZ123TT', {
        token: 'open-token',
        country: 'FR',
      })
      expect(result).toMatchObject({ make: 'Renault', model: 'CLIO', year: 2020 })
      expect(mockFetch).toHaveBeenCalledWith(
        'https://automotive.openapi.com/FR-car/EZ123TT',
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer open-token' }),
        })
      )
    })
  })

  // 7. Universal lookupRegistry Facade
  describe('Universal lookupRegistry facade', () => {
    it('routes requests to appropriate adapters based on source', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          Results: [{ Make: 'TOYOTA', Model: 'CAMRY', ModelYear: '2022' }],
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const res = await lookupRegistry('nhtsa', '4T1B11HK5NU000000')
      expect(res).toMatchObject({ make: 'Toyota', model: 'CAMRY', year: 2022 })
    })

    it('throws informative error when credentials are not configured', async () => {
      await expect(lookupRegistry('regcheck', 'NSW123')).rejects.toThrow(
        /RegCheck username is required/
      )
      await expect(lookupRegistry('vegvesen', 'EL12345')).rejects.toThrow(
        /Statens vegvesen API key is required/
      )
      await expect(lookupRegistry('openapi-automotive', 'AB123CD')).rejects.toThrow(
        /OpenAPI Automotive token is required/
      )
    })
  })
})
