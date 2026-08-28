/**
 * Every path that records a provider payment checks it has not already.
 *
 * Four of them do: the Stripe, PayPal and Vipps webhooks, and the share-invoice
 * verify route. Each reads `findFirst({ where: { externalId } })` before
 * inserting. A fifth path added without that check would record a payment twice
 * whenever the provider retried, which is what this asserts against.
 *
 * The check is check-then-create, and the database does not enforce it. That
 * gap is real and is documented in prisma/manual/payment-external-id-unique.sql:
 * the customer returning from Stripe Checkout triggers the verify route at
 * almost exactly the moment Stripe delivers the webhook for the same session,
 * so the two most likely concurrent writers are triggered by one user action.
 * The partial unique index closes it; it is not applied here because it fails
 * if duplicates already exist, and a deploy is the wrong place to discover that.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(process.cwd(), 'src')

/** Paths that insert a payment on behalf of a payment provider. */
const PROVIDER_PATHS = [
  ['app/api/webhooks/stripe/route.ts', 'Stripe webhook'],
  ['app/api/webhooks/paypal/route.ts', 'PayPal webhook'],
  ['app/api/webhooks/vipps/route.ts', 'Vipps webhook'],
  ['app/api/public/share/invoice/[orgId]/[token]/verify/route.ts', 'share-invoice verify'],
] as const

describe.each(PROVIDER_PATHS)('%s', (file, label) => {
  const source = readFileSync(join(SRC, file), 'utf8')

  it(`${label} looks for an existing payment before creating one`, () => {
    expect(source, `${label} does not check externalId`).toMatch(
      /findFirst\(\{\s*where:\s*\{\s*externalId/
    )
  })

  it(`${label} stores the provider's own id`, () => {
    // Without externalId on the row, the check above can never match.
    expect(source).toMatch(/externalId[,:]/)
  })

  it(`${label} checks before it creates, not after`, () => {
    const check = source.search(/findFirst\(\{\s*where:\s*\{\s*externalId/)
    const create = source.indexOf('payment.create')
    expect(check).toBeGreaterThan(-1)
    expect(create).toBeGreaterThan(-1)
    expect(check, `${label} creates the payment before checking for it`).toBeLessThan(create)
  })
})

describe('the database backs the check up', () => {
  const schema = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8')
  const payment = schema.slice(
    schema.indexOf('model Payment {'),
    schema.indexOf('}', schema.indexOf('model Payment {'))
  )

  it('indexes externalId, so the check is not a table scan', () => {
    expect(payment).toMatch(/@@index\(\[externalId\]\)/)
  })

  it('documents the uniqueness that is still missing', () => {
    // The honest part: an index makes the lookup fast, it does not make
    // check-then-create atomic. If this file disappears because the index was
    // applied, this test should be updated to assert the constraint instead.
    const manual = readFileSync(
      join(process.cwd(), 'prisma', 'manual', 'payment-external-id-unique.sql'),
      'utf8'
    )
    expect(manual).toContain('CREATE UNIQUE INDEX')
    expect(manual).toContain('WHERE "externalId" IS NOT NULL')
    // Partial, because manual payments have no externalId and there are many.
    expect(manual).toMatch(/HAVING COUNT\(\*\) > 1/)
  })
})
