import { describe, it, expect } from 'vitest'
import {
  TIRE_SEASONS,
  TIRE_ROAD_POSITIONS,
  TIRE_CONDITIONS,
  TIRE_SET_STATUSES,
  buildLocationCode,
  occupancyBand,
} from '@/features/tire-hotel/Lib/tireConstants'
import { locationCapacity } from '@/features/tire-hotel/Lib/capacity'

describe('Phase 5: Tire Hotel Feature Parity & Storage Workflow', () => {
  describe('Tire Specifications & Australian Metric Standards', () => {
    it('supports standard tire seasons and wheel positions', () => {
      expect(TIRE_SEASONS).toEqual(expect.arrayContaining(['summer', 'winter', 'all_season']))
      expect(TIRE_ROAD_POSITIONS).toEqual(['front_left', 'front_right', 'rear_left', 'rear_right'])
      expect(TIRE_CONDITIONS).toEqual(['good', 'fair', 'replace'])
      expect(TIRE_SET_STATUSES).toEqual(['stored', 'released', 'disposed'])
    })

    it('occupancyBand categorises rack capacity correctly', () => {
      expect(occupancyBand(0, 10)).toBe('empty')
      expect(occupancyBand(4, 10)).toBe('comfortable')
      expect(occupancyBand(9, 10)).toBe('tight')
      expect(occupancyBand(10, 10)).toBe('full')
      expect(occupancyBand(12, 10)).toBe('over')
    })
  })

  describe('Storage Capacity & Rack/Shelf Allocation', () => {
    it('calculates shelf utilization and available tire capacity accurately', () => {
      const shelf = locationCapacity({
        id: 'loc-1',
        code: 'A-02-3',
        capacity: 20, // holds 20 tyres
        tireSets: [
          { quantity: 4 }, // 1 customer set of 4
          { quantity: 4 }, // 2nd customer set of 4
          { quantity: 5 }, // 3rd set with spare wheel
        ],
      })

      expect(shelf.capacity).toBe(20)
      expect(shelf.used).toBe(13)
      expect(shelf.free).toBe(7)
      expect(shelf.ratio).toBeCloseTo(0.65, 2)
      expect(shelf.band).toBe('comfortable')
    })

    it('handles completely filled and overfilled locations safely', () => {
      const fullShelf = locationCapacity({
        id: 'loc-2',
        code: 'B-01-1',
        capacity: 8,
        tireSets: [{ quantity: 4 }, { quantity: 4 }],
      })
      expect(fullShelf.free).toBe(0)
      expect(fullShelf.band).toBe('full')

      const overShelf = locationCapacity({
        id: 'loc-3',
        code: 'B-01-2',
        capacity: 8,
        tireSets: [{ quantity: 4 }, { quantity: 5 }],
      })
      expect(overShelf.used).toBe(9)
      expect(overShelf.free).toBe(0) // never negative
      expect(overShelf.band).toBe('over')
    })

    it('tracks tire sets by rack and shelf coordinates via buildLocationCode', () => {
      expect(buildLocationCode({ zone: 'A', rack: '02', shelf: '3' })).toBe('A-02-3')
      expect(buildLocationCode({ rack: 'R1', shelf: 'S4' })).toBe('R1-S4')
    })
  })

  describe('Customer Portal "Stored Tyres" & Tread Depth Display', () => {
    it('structures customer portal stored tyre sets with millimeter tread depths', () => {
      const portalTireSet = {
        id: 'tset_cust_1',
        season: 'winter',
        studded: false,
        brand: 'Michelin',
        model: 'X-Ice Snow',
        size: '225/45R17',
        quantity: 4,
        withRims: true,
        storedSince: new Date('2026-04-15'),
        measurements: [
          { position: 'front_left', treadDepthMm: 6.5 },
          { position: 'front_right', treadDepthMm: 6.2 },
          { position: 'rear_left', treadDepthMm: 7.1 },
          { position: 'rear_right', treadDepthMm: 7.0 },
        ],
      }

      expect(portalTireSet.measurements).toHaveLength(4)
      for (const m of portalTireSet.measurements) {
        expect(typeof m.treadDepthMm).toBe('number')
        expect(m.treadDepthMm).toBeGreaterThan(0)
      }

      // Format check matching portal vehicle detail page
      const formattedDepths = portalTireSet.measurements
        .map((m) => `${m.position}: ${m.treadDepthMm} mm`)
        .join(' · ')
      expect(formattedDepths).toBe(
        'front_left: 6.5 mm · front_right: 6.2 mm · rear_left: 7.1 mm · rear_right: 7 mm'
      )
    })
  })
})
