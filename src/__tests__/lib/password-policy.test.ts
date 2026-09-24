import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { passwordPolicyError } from '@/lib/password-policy'

describe('passwordPolicyError', () => {
  it.each(['Qa-Passw0rd!', 'Abcdef1!', 'Tr0ub4dor&3xyz'])('accepts %j', (pw) => {
    expect(passwordPolicyError(pw)).toBeNull()
  })

  it.each([
    ['too short', 'Ab1!'],
    ['no upper case', 'abcdefg1!'],
    ['no lower case', 'ABCDEFG1!'],
    ['no digit', 'Abcdefgh!'],
    ['no symbol', 'Abcdefgh1'],
    ['over 128 characters', `Aa1!${'x'.repeat(130)}`],
  ])('refuses a password with %s', (_why, pw) => {
    expect(passwordPolicyError(pw)).not.toBeNull()
  })
})

describe('the rule is enforced by the server, not only the form', () => {
  const auth = readFileSync(join(process.cwd(), 'src/lib/auth.ts'), 'utf8')

  it('checks every path that sets a password', () => {
    expect(auth).toContain('passwordPolicyError(candidate)')
    for (const path of ["'/sign-up/email'", "'/reset-password'", "'/change-password'"]) {
      expect(auth).toContain(path)
    }
  })
})
