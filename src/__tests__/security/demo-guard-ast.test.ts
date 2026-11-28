import { describe, expect, it } from 'vitest'
import { isDemoBlockedSettingKey } from '@/lib/demo'

describe('demoGuard settings key protection', () => {
  it('blocks payment credentials from being updated in demo mode', () => {
    expect(isDemoBlockedSettingKey('payment.stripe.secretKey')).toBe(true)
    expect(isDemoBlockedSettingKey('payment.stripe.publishableKey')).toBe(true)
    expect(isDemoBlockedSettingKey('payment.paypal.clientId')).toBe(true)
    expect(isDemoBlockedSettingKey('payment.providersEnabled')).toBe(true)
  })

  it('permits harmless visual and operational settings', () => {
    expect(isDemoBlockedSettingKey('workshop.name')).toBe(false)
    expect(isDemoBlockedSettingKey('workshop.timezone')).toBe(false)
    expect(isDemoBlockedSettingKey('appearance.theme')).toBe(false)
    expect(isDemoBlockedSettingKey('workshop.opening_hours')).toBe(false)
  })
})
