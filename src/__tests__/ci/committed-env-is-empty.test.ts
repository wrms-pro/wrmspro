/**
 * The committed src/lib/env.ts carries no values.
 *
 * scripts/generate-env.js bakes the deployment's secrets into that file during
 * an Amplify build. A local `npm run build` used to do the same with the
 * developer's .env, and the result -- database password, auth secret, Stripe
 * keys -- was committed and pushed. The generator now skips local builds; this
 * catches a generated copy that is about to be committed anyway.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(join(process.cwd(), 'src/lib/env.ts'), 'utf8')

describe('src/lib/env.ts', () => {
  it('is the empty stub, not a generated copy with secrets', () => {
    expect(source).toMatch(/export const generatedEnv: Record<string, string> = \{\s*\};?/)
  })

  it('names no environment variable', () => {
    expect(source).not.toMatch(
      /"(DATABASE_URL|BETTER_AUTH_SECRET|STRIPE_SECRET_KEY|GOOGLE_CLIENT_SECRET|TURNSTILE_SECRET_KEY)"\s*:/
    )
  })
})
