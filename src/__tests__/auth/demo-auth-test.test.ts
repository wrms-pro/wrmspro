import { describe, it, expect } from 'vitest'
import { auth } from '@/lib/auth'

describe('Better Auth API methods inspection', () => {
  it('inspects auth.api methods', () => {
    const keys = Object.keys(auth.api)
    expect(keys).toContain('signInEmail')
    expect(typeof auth.api.signInEmail).toBe('function')
  })
})
