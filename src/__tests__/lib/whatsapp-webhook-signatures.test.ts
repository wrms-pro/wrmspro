/**
 * The signature checks on the two inbound WhatsApp webhooks.
 *
 * These decide whether a delivery is genuinely from Meta or Twilio, and both
 * were previously untested: the functions are module-private, so nothing could
 * reach them. They are reachable through the adapter's `receive`, which is how
 * production reaches them too.
 *
 * The cases that matter are the ones a bare timingSafeEqual gets wrong -- a
 * signature of the wrong length, an absent header, an unconfigured credential
 * -- because there the difference is between a rejected webhook and a thrown
 * TypeError.
 */
import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { metaAdapter } from '@/lib/whatsapp/adapters/meta'
import { twilioAdapter } from '@/lib/whatsapp/adapters/twilio'
import type { WhatsappContext } from '@/lib/whatsapp/types'

const APP_SECRET = 'meta-app-secret'
const BODY = JSON.stringify({ entry: [] })

const context = (credentials: Record<string, string>): WhatsappContext => ({
  organizationId: 'org-1',
  from: '4915112345678',
  credentials,
})

function metaRequest(signature: string | null, body = BODY) {
  const headers = new Headers()
  if (signature !== null) headers.set('x-hub-signature-256', signature)
  return new Request('https://example.test/api/webhooks/whatsapp', {
    method: 'POST',
    headers,
    body,
  })
}

const validSignature = (body: string, secret = APP_SECRET) =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`

describe('Meta webhook signature', () => {
  const ctx = context({ appSecret: APP_SECRET })

  it('accepts a correctly signed delivery', async () => {
    await expect(metaAdapter.receive(metaRequest(validSignature(BODY)), ctx)).resolves.toEqual({
      inbound: [],
      statuses: [],
    })
  })

  it('rejects a delivery signed with the wrong secret', async () => {
    const forged = validSignature(BODY, 'not-the-app-secret')
    await expect(metaAdapter.receive(metaRequest(forged), ctx)).rejects.toThrow(
      'Invalid webhook signature'
    )
  })

  it('rejects a valid signature for a different body', async () => {
    // Replaying yesterday's signature over today's payload.
    const signature = validSignature(JSON.stringify({ entry: [{ changes: [] }] }))
    await expect(metaAdapter.receive(metaRequest(signature), ctx)).rejects.toThrow(
      'Invalid webhook signature'
    )
  })

  describe('malformed signatures are rejected, not thrown over', () => {
    it.each([
      ['no header at all', null],
      ['missing the sha256= prefix', createHmac('sha256', APP_SECRET).update(BODY).digest('hex')],
      ['empty', ''],
      ['prefix only', 'sha256='],
      ['far too short', 'sha256=ab'],
      ['far too long', `sha256=${'a'.repeat(500)}`],
      ['not hex at all', `sha256=${'z'.repeat(64)}`],
      ['wrong algorithm prefix', `sha1=${'a'.repeat(40)}`],
    ])('%s', async (_label, header) => {
      await expect(metaAdapter.receive(metaRequest(header), ctx)).rejects.toThrow(
        'Invalid webhook signature'
      )
    })
  })

  it('skips verification when no app secret is configured', async () => {
    // Documented existing behaviour, asserted so it cannot change by accident:
    // an org that has not set an app secret accepts unsigned deliveries.
    await expect(metaAdapter.receive(metaRequest(null), context({}))).resolves.toEqual({
      inbound: [],
      statuses: [],
    })
  })
})

describe('Meta subscribe handshake', () => {
  const verifyRequest = (params: Record<string, string>) =>
    new Request(`https://example.test/hook?${new URLSearchParams(params)}`)

  const subscribe = (token: string) => ({
    'hub.mode': 'subscribe',
    'hub.verify_token': token,
    'hub.challenge': 'challenge-123',
  })

  it('echoes the challenge for the right token', async () => {
    const ctx = context({ verifyToken: 'correct-token' })
    const response = await metaAdapter.verify?.(verifyRequest(subscribe('correct-token')), ctx)
    expect(response?.status).toBe(200)
    expect(await response?.text()).toBe('challenge-123')
  })

  it('refuses the wrong token', async () => {
    const ctx = context({ verifyToken: 'correct-token' })
    const response = await metaAdapter.verify?.(verifyRequest(subscribe('wrong-token')), ctx)
    expect(response?.status).toBe(403)
  })

  it('refuses when no verify token is configured', async () => {
    // The regression this guards: comparing against an unconfigured credential
    // used to be `undefined === token`, a clean false. Hashing undefined throws,
    // which would turn a 403 into a 500.
    const response = await metaAdapter.verify?.(verifyRequest(subscribe('any-token')), context({}))
    expect(response?.status).toBe(403)
  })
})

describe('Twilio webhook token', () => {
  const ctx = context({ webhookToken: 'twilio-shared-token' })

  const twilioRequest = (query: string) =>
    new Request(`https://example.test/api/webhooks/whatsapp${query}`, {
      method: 'POST',
      body: new URLSearchParams({ MessageSid: 'SM1', MessageStatus: 'delivered' }),
    })

  it('accepts the correct token', async () => {
    const events = await twilioAdapter.receive(twilioRequest('?token=twilio-shared-token'), ctx)
    expect(events.statuses).toHaveLength(1)
  })

  describe('rejects anything else', () => {
    it.each([
      ['wrong token', '?token=nope'],
      ['no token parameter', ''],
      ['empty token', '?token='],
      ['a prefix of the token', '?token=twilio-shared'],
      ['a much longer token', `?token=${'x'.repeat(5000)}`],
    ])('%s', async (_label, query) => {
      await expect(twilioAdapter.receive(twilioRequest(query), ctx)).rejects.toThrow(
        'Invalid webhook token'
      )
    })
  })

  it('skips the check when no token is configured', async () => {
    const events = await twilioAdapter.receive(twilioRequest(''), context({}))
    expect(events.statuses).toHaveLength(1)
  })
})
