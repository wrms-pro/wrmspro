/**
 * Plan pricing is a locked business value.
 *
 * Starter $85 / $68, Small $115 / $92, Team $150 / $120, Large $250 / $200
 * (monthly / per month billed annually). If one of these is meant to change,
 * that is a pricing decision, not a refactor: change it here and in
 * src/lib/pricing.ts together, on purpose.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PLAN_PRICING, PRICED_PLANS } from '@/lib/pricing'

describe('plan pricing', () => {
  it('has exactly the locked figures', () => {
    expect(PLAN_PRICING).toEqual({
      starter: { name: 'Starter', monthly: 85, annualMonthly: 68, users: 1 },
      small: { name: 'Small', monthly: 115, annualMonthly: 92, users: 3 },
      team: { name: 'Team', monthly: 150, annualMonthly: 120, users: 6 },
      large: { name: 'Large', monthly: 250, annualMonthly: 200, users: 15 },
    })
  })

  it('keeps the plan order', () => {
    expect(PRICED_PLANS).toEqual(['starter', 'small', 'team', 'large'])
  })

  // The surfaces that used to hold their own copy. Each must read the shared
  // module; a literal price reappearing in one is how the copies drift.
  const SURFACES = [
    'app/(public)/page.tsx',
    'app/(public)/pricing/pricing-plans.tsx',
    'app/api/webhooks/subscription/route.ts',
    'features/onboarding/Actions/finalizeOnboarding.ts',
    'features/onboarding/Actions/provisionOnboarding.ts',
    'features/subscription/Components/subscription-settings.tsx',
  ]

  it.each(SURFACES)('%s reads the shared pricing', (file) => {
    const src = readFileSync(join(process.cwd(), 'src', file), 'utf8')
    expect(src).toContain('@/lib/pricing')
    expect(src).not.toMatch(/(monthlyPrice|annualPrice|price):\s*(85|115|150|250|68|92|120|200)\b/)
    expect(src).not.toMatch(/'\$(85|115|150|250)'/)
  })
})
