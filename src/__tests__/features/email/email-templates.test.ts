/**
 * Email templates: an edit is the email that goes out.
 *
 *  - rendering escapes every value, keeps paragraphs, and drops a paragraph
 *    left empty by a note nobody typed;
 *  - a template that loses a link it needs, or uses a placeholder that does
 *    not exist, cannot be saved;
 *  - the real send path (customer message) uses the saved wording, and the
 *    built-in one when nothing is saved.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({ getCachedSession: vi.fn(), getCachedMembership: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn(), logAuditAfterResponse: vi.fn() }))
vi.mock('@/lib/email', () => ({
  sendOrgMail: vi.fn().mockResolvedValue(undefined),
  getOrgFromAddress: vi.fn().mockResolvedValue('Workshop <noreply@example.com>'),
}))
vi.mock('@/lib/features', () => ({
  requireFeature: vi.fn().mockResolvedValue(undefined),
  getFeatures: vi.fn(),
}))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    organization: { findUnique: vi.fn() },
    appSetting: { findMany: vi.fn(), findFirst: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { sendOrgMail } from '@/lib/email'
import {
  EMAIL_TEMPLATES,
  emailTemplateKeys,
  renderEmailTemplate,
  resolveEmailTemplate,
  validateEmailTemplate,
} from '@/features/email/Lib/emailTemplates'
import { sendNotificationEmail } from '@/features/email/Actions/emailActions'
import {
  resetEmailTemplate,
  saveEmailTemplate,
} from '@/features/email/Actions/emailTemplateActions'

const builtIn = (kind: keyof typeof EMAIL_TEMPLATES) => ({
  subject: EMAIL_TEMPLATES[kind].defaultSubject,
  body: EMAIL_TEMPLATES[kind].defaultBody,
})

describe('renderEmailTemplate', () => {
  it('escapes values, keeps paragraphs and line breaks', () => {
    const { subject, html } = renderEmailTemplate(
      { subject: 'Invoice {invoiceNumber}', body: 'Hi {customerName},\nthanks.\n\nSee you soon.' },
      { invoiceNumber: 'INV-1', customerName: '<script>alert(1)</script>' }
    )
    expect(subject).toBe('Invoice INV-1')
    expect(html).toBe(
      '<p>Hi &lt;script&gt;alert(1)&lt;/script&gt;,<br/>thanks.</p>\n<p>See you soon.</p>'
    )
  })

  it('drops a paragraph left empty by an untyped note', () => {
    const { html } = renderEmailTemplate(builtIn('invoiceSent'), { message: '' })
    expect(html).toBe('<p>Please find your invoice attached.</p>')
  })

  it('renders a link as a link, escaped', () => {
    const { html } = renderEmailTemplate(
      { subject: 's', body: 'Go: {link}' },
      { link: 'https://x.test/a?b=1&c="2"' }
    )
    expect(html).toBe(
      '<p>Go: <a href="https://x.test/a?b=1&amp;c=&quot;2&quot;">https://x.test/a?b=1&amp;c=&quot;2&quot;</a></p>'
    )
  })

  it('keeps line breaks inside a typed message', () => {
    const { html } = renderEmailTemplate(builtIn('customerMessage'), {
      message: 'Line one\nLine two',
    })
    expect(html).toBe('<p>Line one<br/>Line two</p>')
  })
})

describe('validateEmailTemplate', () => {
  it('accepts every built-in template', () => {
    for (const template of Object.values(EMAIL_TEMPLATES)) {
      expect(
        validateEmailTemplate(template.kind, template.defaultSubject, template.defaultBody),
        template.kind
      ).toBeNull()
    }
  })

  it('refuses unknown placeholders, missing required ones, and empty text', () => {
    expect(validateEmailTemplate('invoiceSent', 'Invoice {invoiceNumbr}', 'x')).toMatch(
      /Unknown placeholder: \{invoiceNumbr\}/
    )
    expect(validateEmailTemplate('portalSignIn', 'Sign in', 'Hello {customerName}')).toMatch(
      /must include \{link\}/
    )
    expect(validateEmailTemplate('quoteSent', '  ', 'x')).toMatch(/subject cannot be empty/)
    expect(validateEmailTemplate('quoteSent', 'x', '')).toMatch(/message cannot be empty/)
  })
})

describe('resolveEmailTemplate', () => {
  it('uses the saved wording, else the built-in one', () => {
    const keys = emailTemplateKeys('quoteSent')
    expect(resolveEmailTemplate('quoteSent', {})).toMatchObject({
      isCustom: false,
      subject: EMAIL_TEMPLATES.quoteSent.defaultSubject,
    })
    expect(resolveEmailTemplate('quoteSent', { [keys.subject]: 'S', [keys.body]: 'B' })).toEqual({
      subject: 'S',
      body: 'B',
      isCustom: true,
    })
  })
})

describe('the real send path uses the template', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
    vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
      fn(db)) as never)
    vi.mocked(getCachedSession).mockResolvedValue({ user: { id: 'u1' } } as never)
    vi.mocked(getCachedMembership).mockResolvedValue({
      organizationId: 'org-a',
      role: 'owner',
      roleId: null,
      customRole: null,
    } as never)
    vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
    vi.mocked(db.organization.findUnique).mockResolvedValue({ name: 'QA Motors' } as never)
  })

  it('sends the built-in wording when nothing is saved', async () => {
    vi.mocked(db.appSetting.findMany).mockResolvedValue([] as never)
    await sendNotificationEmail({
      recipientEmail: 'c@example.com',
      subject: 'Ready',
      body: 'Come get it',
    })
    const mail = vi.mocked(sendOrgMail).mock.calls[0][1] as { subject: string; html: string }
    expect(mail.subject).toBe('Ready')
    expect(mail.html).toContain('<p>Come get it</p>')
  })

  it('sends the saved wording once one is saved', async () => {
    const keys = emailTemplateKeys('customerMessage')
    vi.mocked(db.appSetting.findMany).mockImplementation((async (args: {
      where: { key?: { in?: string[] } }
    }) =>
      args.where.key?.in?.includes(keys.subject)
        ? [
            { key: keys.subject, value: '[{companyName}] {subject}' },
            { key: keys.body, value: 'Hello from {companyName}.\n\n{message}' },
          ]
        : []) as never)
    await sendNotificationEmail({
      recipientEmail: 'c@example.com',
      subject: 'Ready',
      body: '<b>Come</b>',
    })
    const mail = vi.mocked(sendOrgMail).mock.calls[0][1] as { subject: string; html: string }
    expect(mail.subject).toBe('[QA Motors] Ready')
    expect(mail.html).toContain('<p>Hello from QA Motors.</p>')
    // The typed message is escaped now; it used to be written into the HTML raw.
    expect(mail.html).toContain('&lt;b&gt;Come&lt;/b&gt;')
  })

  it('saves valid wording, refuses invalid, and restores by removing the stored copy', async () => {
    const ok = await saveEmailTemplate({
      kind: 'portalSignIn',
      subject: 'Sign in',
      body: 'Hi {customerName}: {link}',
    })
    expect(ok.success).toBe(true)
    expect(vi.mocked(db.appSetting.upsert)).toHaveBeenCalledTimes(2)

    const bad = await saveEmailTemplate({
      kind: 'portalSignIn',
      subject: 'Sign in',
      body: 'No link here',
    })
    expect(bad.success).toBe(false)
    expect(bad.error).toMatch(/must include \{link\}/)
    expect(vi.mocked(db.appSetting.upsert)).toHaveBeenCalledTimes(2)

    await resetEmailTemplate({ kind: 'portalSignIn' })
    expect(vi.mocked(db.appSetting.deleteMany).mock.calls[0][0]).toEqual({
      where: {
        organizationId: 'org-a',
        key: { in: ['email.template.portalSignIn.subject', 'email.template.portalSignIn.body'] },
      },
    })
  })
})
