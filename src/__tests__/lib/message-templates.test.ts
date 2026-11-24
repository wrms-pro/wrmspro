/**
 * Message templates, and the four lists that used to have to agree.
 *
 * The wording a workshop can edit was defined in `settingsSchema` (the keys),
 * `lib/sms-templates.ts` (the defaults), `getSmsTemplates` (the read list) and
 * the templates settings screen (the fields). Nothing checked that the four
 * matched, and they did not: five `TELEGRAM_TEMPLATE_*` keys existed in the
 * schema and in none of the others, so a workshop could not set a Telegram
 * template and nothing would have read one if they had.
 *
 * A setting key nobody reads is a promise the product does not keep, and it
 * looks exactly like a feature from the outside.
 */
import { describe, expect, it } from 'vitest'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import {
  MESSAGE_KINDS,
  MESSAGE_TEMPLATES,
  TEMPLATE_CHANNELS,
  defaultsFor,
  interpolate,
  renderTemplate,
  settingKeysFor,
  templateText,
} from '@/lib/notifications/templates'

/** Every `*_TEMPLATE_*` key the settings vocabulary declares. */
function declaredTemplateKeys(): string[] {
  return Object.entries(SETTING_KEYS)
    .filter(([name]) => /_TEMPLATE_/.test(name))
    .map(([, value]) => value as string)
}

describe('the registry', () => {
  it('covers every template setting key the schema declares', () => {
    const inRegistry = new Set(TEMPLATE_CHANNELS.flatMap((channel) => settingKeysFor(channel)))
    const orphaned = declaredTemplateKeys().filter((key) => !inRegistry.has(key))

    expect(
      orphaned,
      'These setting keys are declared and read by nothing. Add them to ' +
        'MESSAGE_TEMPLATES, or delete them — a key the product offers and ' +
        'never consults is worse than one that does not exist.'
    ).toEqual([])
  })

  it('found keys to check', () => {
    // Vacuity guard. If the name pattern stops matching, the assertion above
    // passes against an empty list and says nothing.
    expect(declaredTemplateKeys().length).toBeGreaterThan(10)
  })

  it('lists each kind exactly once', () => {
    expect(MESSAGE_TEMPLATES.map((t) => t.kind).sort()).toEqual([...MESSAGE_KINDS].sort())
  })

  it('gives every channel it names a key and a fallback', () => {
    for (const template of MESSAGE_TEMPLATES) {
      for (const channel of TEMPLATE_CHANNELS) {
        const key = template.settingKey[channel]
        const fallback = template.fallback[channel]
        // One without the other is a message that either cannot be edited or
        // cannot be sent.
        expect(Boolean(key), `${template.kind}/${channel}: key without fallback`).toBe(
          Boolean(fallback)
        )
      }
    }
  })

  it('declares every placeholder its fallback text uses', () => {
    for (const template of MESSAGE_TEMPLATES) {
      for (const text of Object.values(template.fallback)) {
        for (const [, name] of text.matchAll(/\{(\w+)\}/g)) {
          expect(
            template.variables,
            `${template.kind} uses {${name}} but does not offer it`
          ).toContain(name)
        }
      }
    }
  })
})

describe('interpolate', () => {
  it('fills in what it knows', () => {
    expect(
      interpolate('Hi {customer_name}, ready at {company_name}', {
        customer_name: 'Ada',
        company_name: 'Acme',
      })
    ).toBe('Hi Ada, ready at Acme')
  })

  it('leaves an unknown placeholder as written', () => {
    // Blanking it produces a message that reads as finished and is missing the
    // only useful part — a link, an amount — which nobody notices until a
    // customer asks what was meant.
    expect(interpolate('View it: {share_link}', {})).toBe('View it: {share_link}')
  })

  it('does not treat an empty value as unknown', () => {
    expect(interpolate('Hi {customer_name}!', { customer_name: '' })).toBe('Hi !')
  })
})

describe('templateText', () => {
  it('prefers the workshop’s own wording', () => {
    const text = templateText('invoiceReady', 'sms', {
      [SETTING_KEYS.SMS_TEMPLATE_INVOICE_READY]: 'Custom: {share_link}',
    })
    expect(text).toBe('Custom: {share_link}')
  })

  it('falls back when the workshop has set only whitespace', () => {
    // An empty box in the settings screen means "use the default", not "send
    // an empty SMS".
    const text = templateText('invoiceReady', 'sms', {
      [SETTING_KEYS.SMS_TEMPLATE_INVOICE_READY]: '   ',
    })
    expect(text).toContain('Your invoice is ready')
  })

  it('returns nothing for a channel with no template for that message', () => {
    // inspectionReady has no Telegram key declared, and one is not invented.
    expect(templateText('inspectionReady', 'telegram', {})).toBe('')
  })

  it('renders Telegram wording, which previously did not exist anywhere', () => {
    expect(renderTemplate('invoiceReady', 'telegram', {}, { share_link: 'https://x' })).toBe(
      'Your invoice is ready. View it here: https://x'
    )
  })
})

describe('the SMS view onto the registry', () => {
  it('still exposes a default for every SMS key', async () => {
    const { SMS_TEMPLATE_DEFAULTS } = await import('@/lib/sms-templates')
    for (const key of settingKeysFor('sms')) {
      expect(SMS_TEMPLATE_DEFAULTS[key], `no default for ${key}`).toBeTruthy()
    }
    // And nothing beyond them: a default for a key the registry does not know
    // is wording that can never be edited or reset.
    expect(Object.keys(SMS_TEMPLATE_DEFAULTS).sort()).toEqual(settingKeysFor('sms').sort())
    expect(SMS_TEMPLATE_DEFAULTS).toEqual(defaultsFor('sms'))
  })
})
