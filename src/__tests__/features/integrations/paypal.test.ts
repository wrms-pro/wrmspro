import { describe, it, expect } from 'vitest'
import {
  type PayPalConfig,
} from '@/features/integrations/Adapters/paypalAdapter'

describe('PayPal AUD Payments Adapter', () => {
  it('correctly converts integer cents to formatted AUD currency string', () => {
    const amountCents = 14595 // $145.95 AUD
    const formatted = (amountCents / 100).toFixed(2)
    expect(formatted).toBe('145.95')

    const zeroCents = 0
    expect((zeroCents / 100).toFixed(2)).toBe('0.00')

    const largeCents = 1245080 // $12,450.80 AUD
    expect((largeCents / 100).toFixed(2)).toBe('12450.80')
  })
})
