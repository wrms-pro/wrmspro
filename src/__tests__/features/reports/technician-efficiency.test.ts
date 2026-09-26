/**
 * Clocked against billed: efficiency is billed hours over clocked hours.
 *
 * The one rule that matters beyond the division: no clocked time is "not
 * measured", never 0% and never a divide-by-zero.
 */
import { describe, expect, it } from 'vitest'
import { efficiencyOf } from '@/features/reports/Lib/reportQueries'

describe('efficiencyOf', () => {
  it('is billed over clocked, as a whole percentage', () => {
    expect(efficiencyOf(1.5, 90)).toBe(100)
    expect(efficiencyOf(1.5, 120)).toBe(75)
    // Book time above the clock is common and worth seeing.
    expect(efficiencyOf(3, 120)).toBe(150)
    expect(efficiencyOf(0, 120)).toBe(0)
  })

  it('has no answer when nothing was clocked', () => {
    expect(efficiencyOf(2, 0)).toBeNull()
    expect(efficiencyOf(2, null)).toBeNull()
  })
})
