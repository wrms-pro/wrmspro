import { describe, expect, it } from 'vitest'
import { redactLogText, redactLogValue } from '@/lib/redact-log-text'

// Shape of the real error captured when the two-factor insert failed.
const PRISMA_ERROR = `
Invalid \`prisma.twoFactor.create()\` invocation:

{
  data: {
    secret: "b5642d32537bc0c0d2e98cc104faf392049c94e153007fca27dbbb4f8b6f26ab",
    backupCodes: "763d1153dffb3eb98f965d452556f9d3f96713f7302a286cd0a8a05ea28aac35",
    userId: "L0H6yKxImpbNV0F0JuqXxChE1ZJ2g8sh",
    verified: false,
  },
  select: undefined
}

Unknown argument \`verified\`. Available options are marked with ?.`

describe('redactLogText', () => {
  it('drops the arguments Prisma prints in a validation error', () => {
    const out = redactLogText(PRISMA_ERROR)
    expect(out).not.toContain('b5642d32')
    expect(out).not.toContain('763d1153')
    expect(out).toContain('[arguments redacted]')
    // The part that explains the failure survives.
    expect(out).toContain('Unknown argument `verified`')
  })

  it('redacts key = value secrets and long hex or token strings', () => {
    const out = redactLogText('password=hunter2 token: "abc" id deadbeefdeadbeefdeadbeefdeadbeef00')
    expect(out).not.toContain('hunter2')
    expect(out).not.toContain('deadbeefdeadbeef')
  })

  it('leaves ordinary messages alone', () => {
    expect(redactLogText('Invalid password for user')).toBe('Invalid password for user')
  })

  it('scrubs Error messages and stacks without mutating the original', () => {
    const err = new Error(PRISMA_ERROR)
    const out = redactLogValue(err) as Error
    expect(out.message).not.toContain('b5642d32')
    expect(out.stack).not.toContain('b5642d32')
    expect(err.message).toContain('b5642d32')
  })
})
