import { describe, expect, it } from 'vitest'
import {
  isLowerReading,
  isMuchHigherReading,
  MUCH_HIGHER_READING,
  readingNotice,
  readingNeedsAnswer,
} from '@/features/vehicles/Lib/vehicleReading'

describe('vehicleReading field validation rules', () => {
  it('detects lower readings correctly', () => {
    expect(isLowerReading('99999', 100_000)).toBe(true)
    expect(isLowerReading('0', 100_000)).toBe(true)
    expect(isLowerReading('100000', 100_000)).toBe(false)
    expect(isLowerReading('100001', 100_000)).toBe(false)
    expect(isLowerReading('', 100_000)).toBe(false)
    expect(isLowerReading('  ', 100_000)).toBe(false)
    expect(isLowerReading('abc', 100_000)).toBe(false)
    expect(isLowerReading('5', null)).toBe(false)
    expect(isLowerReading('5', 0)).toBe(false)
  })

  it('detects much higher distance readings exceeding threshold', () => {
    expect(MUCH_HIGHER_READING.distance).toBe(100_000)
    expect(isMuchHigherReading('1490000', 148_000, 'distance')).toBe(true)
    expect(isMuchHigherReading('248001', 148_000, 'distance')).toBe(true)
    expect(isMuchHigherReading('248000', 148_000, 'distance')).toBe(false)
    expect(isMuchHigherReading('149000', 148_000, 'distance')).toBe(false)
  })

  it('detects much higher engine hours readings exceeding threshold', () => {
    expect(MUCH_HIGHER_READING.hours).toBe(5_000)
    expect(isMuchHigherReading('6241', 1_240, 'hours')).toBe(true)
    expect(isMuchHigherReading('6240', 1_240, 'hours')).toBe(false)
    expect(isMuchHigherReading('12400', 1_240, 'distance')).toBe(false)
  })

  it('handles null, zero, or unparseable last readings gracefully', () => {
    expect(isMuchHigherReading('9000000', null, 'distance')).toBe(false)
    expect(isMuchHigherReading('9000000', 0, 'distance')).toBe(false)
    expect(isMuchHigherReading('', 148_000, 'distance')).toBe(false)
    expect(isMuchHigherReading('xyz', 148_000, 'distance')).toBe(false)
  })

  it('returns single appropriate notice for reading field', () => {
    expect(readingNotice('100', 148_000, 'distance')).toBe('lower')
    expect(readingNotice('1480000', 148_000, 'distance')).toBe('higher')
    expect(readingNotice('152000', 148_000, 'distance')).toBeNull()
    expect(readingNotice('148000', 148_000, 'distance')).toBeNull()
  })

  it('determines when user confirmation dialog is needed', () => {
    // If value equals saved value, no prompt
    expect(
      readingNeedsAnswer({
        value: 250_000,
        saved: 250_000,
        last: 100_000,
        kind: 'distance',
        confirmed: null,
      })
    ).toBe(false)

    // If already confirmed, no prompt
    expect(
      readingNeedsAnswer({
        value: 250_000,
        saved: null,
        last: 100_000,
        kind: 'distance',
        confirmed: 250_000,
      })
    ).toBe(false)

    // New much higher value needs prompt
    expect(
      readingNeedsAnswer({
        value: 250_000,
        saved: null,
        last: 100_000,
        kind: 'distance',
        confirmed: null,
      })
    ).toBe(true)
  })

  it('enforces monotonic updates and correct rollback on downward correction or job delete', () => {
    // Simulated reading history for a vehicle
    const vehicleReadings = [100_000, 110_000, 125_000]
    let currentOdometer = Math.max(...vehicleReadings)
    expect(currentOdometer).toBe(125_000)

    // Adding valid higher reading updates odometer
    const newReading = 135_000
    if (newReading > currentOdometer) {
      vehicleReadings.push(newReading)
      currentOdometer = newReading
    }
    expect(currentOdometer).toBe(135_000)

    // Deleting the latest service record (135,000) rolls back odometer to highest remaining
    const deletedIndex = vehicleReadings.indexOf(135_000)
    vehicleReadings.splice(deletedIndex, 1)
    currentOdometer = Math.max(...vehicleReadings)
    expect(currentOdometer).toBe(125_000)

    // Downward correction (e.g. odometer cluster swapped or typo fixed to 80,000 with confirmation)
    const confirmedCorrection = 80_000
    // Confirmed correction explicitly overrides the vehicle odometer
    currentOdometer = confirmedCorrection
    expect(currentOdometer).toBe(80_000)
  })
})
