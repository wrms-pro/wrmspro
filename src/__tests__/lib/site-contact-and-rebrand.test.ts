import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { COMPANY } from '@/lib/company'
import { localBusinessSchema, organizationSchema } from '@/lib/seo'
import { SITE_CONTACT } from '@/lib/site-contact'
import { DEFAULT_SUPPORT_RECIPIENT } from '@/lib/support'

const ROOT = process.cwd()

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

describe('SITE_CONTACT single source of truth & final rebrand sweep', () => {
  it('exposes the canonical Australian support contact details', () => {
    expect(SITE_CONTACT.companyName).toBe('WRMS Pro')
    expect(SITE_CONTACT.email).toBe('support@wrmspro.com.au')
    expect(SITE_CONTACT.phone).toBe('0434 930 437')
    expect(SITE_CONTACT.phoneHref).toBe('tel:+61434930437')
    expect(SITE_CONTACT.telephoneE164).toBe('+61434930437')
    expect(SITE_CONTACT.address.line1).toBe('100 George Street')
    expect(SITE_CONTACT.address.line2).toBe('Sydney NSW 2000, Australia')
    expect(SITE_CONTACT.address.singleLine).toBe('100 George Street, Sydney NSW 2000, Australia')
    expect(SITE_CONTACT.hours.days).toBe('Monday – Friday')
    expect(SITE_CONTACT.hours.start).toBe('8:00 AM')
    expect(SITE_CONTACT.hours.end).toBe('5:00 PM')
    expect(SITE_CONTACT.timezoneLabel).toBe('AEST/AEDT (Australia/Sydney)')
  })

  it('keeps legacy COMPANY alias and DEFAULT_SUPPORT_RECIPIENT synced with SITE_CONTACT', () => {
    expect(COMPANY.email).toBe(SITE_CONTACT.email)
    expect(COMPANY.phone).toBe(SITE_CONTACT.phone)
    expect(COMPANY.phoneHref).toBe(SITE_CONTACT.phoneHref)
    expect(COMPANY.address).toBe(SITE_CONTACT.address.singleLine)
    expect(DEFAULT_SUPPORT_RECIPIENT).toBe(SITE_CONTACT.email)
  })

  it('publishes phone and email in SEO JSON-LD structured data', () => {
    const org = organizationSchema()
    const biz = localBusinessSchema()
    expect(org.email).toBe(SITE_CONTACT.email)
    expect(org.telephone).toBe(SITE_CONTACT.telephoneE164)
    expect(biz.email).toBe(SITE_CONTACT.email)
    expect(biz.telephone).toBe(SITE_CONTACT.telephoneE164)
  })

  it('consumes SITE_CONTACT across public pages/components with zero PST/legacy slogans', () => {
    const publicConsumers = [
      'src/app/(public)/contact/page.tsx',
      'src/app/(public)/page.tsx',
      'src/app/(public)/pricing/page.tsx',
      'src/app/(public)/privacy/page.tsx',
      'src/app/(public)/terms/page.tsx',
      'src/app/(public)/use-cases/page.tsx',
      'src/components/use-case-view.tsx',
      'src/app/(public)/blog/page.tsx',
      'src/app/(public)/blog/[slug]/page.tsx',
      'src/features/docs/Components/feedback.tsx',
    ]

    for (const rel of publicConsumers) {
      const src = readRel(rel)
      expect(src, `${rel} should import SITE_CONTACT`).toContain('@/lib/site-contact')
      expect(src, `${rel} must not contain old phone`).not.toMatch(/9138\s*1894|0291381894/)
      expect(src, `${rel} must not contain PST/PDT/Pacific Time`).not.toMatch(
        /\bPST\b|\bPDT\b|Pacific Time/i
      )
      expect(src, `${rel} must not contain casual HQ slogan`).not.toContain('Come say hello')
      expect(src, `${rel} must not contain torqvoice`).not.toMatch(/torqvoice/i)
      expect(src, `${rel} must not hardcode raw phone`).not.toContain('0434 930 437')
      expect(src, `${rel} must not hardcode raw email`).not.toContain('support@wrmspro.com.au')
    }
  })

  it('uses the valid X-WRMS-Signature webhook header name across all locales', () => {
    const locales = fs.readdirSync(path.join(ROOT, 'messages'))
    for (const loc of locales) {
      const settingsPath = path.join(ROOT, 'messages', loc, 'settings.json')
      if (!fs.existsSync(settingsPath)) continue
      const content = fs.readFileSync(settingsPath, 'utf8')
      expect(content, `${loc}/settings.json`).not.toContain('X-WRMS Pro-Signature')
      expect(content, `${loc}/settings.json`).toContain('X-WRMS-Signature')
    }
  })

  it('routes all public/auth/sidebar/docs WRMS Pro logos to / with zero dead # links and clean .gitignore', () => {
    const home = readRel('src/app/(public)/page.tsx')
    expect(home).not.toMatch(/href=["']#["']/)

    const logoToHomeFiles = [
      'src/app/(public)/contact/page.tsx',
      'src/app/(public)/privacy/page.tsx',
      'src/app/(public)/terms/page.tsx',
      'src/app/(public)/pricing/page.tsx',
      'src/app/(public)/blog/page.tsx',
      'src/app/(public)/blog/[slug]/page.tsx',
      'src/app/(public)/use-cases/page.tsx',
      'src/components/use-case-view.tsx',
      'src/app/(public)/auth/sign-in/sign-in-form.tsx',
      'src/app/(public)/auth/sign-up/sign-up-form.tsx',
      'src/app/(public)/auth/forgot-password/page.tsx',
      'src/app/(public)/auth/reset-password/page.tsx',
      'src/app/(public)/auth/verify-2fa/page.tsx',
      'src/app/(public)/auth/verify-email/page.tsx',
      'src/components/app-sidebar.tsx',
    ]
    for (const rel of logoToHomeFiles) {
      expect(readRel(rel), `${rel} should link logo to /`).toMatch(/href=["']\/["']/)
    }

    const docsLayout = readRel('src/features/docs/lib/layout.shared.tsx')
    expect(docsLayout).toMatch(/url:\s*'\/'/)

    const gitignore = readRel('.gitignore')
    expect(gitignore).toContain('.env')
    expect(gitignore).toContain('.env.local')
    expect(gitignore).toContain('.env.production')

    const webhookScript = readRel('scripts/test-real-stripe-webhook.ts')
    expect(webhookScript).not.toContain('bgDdpl5gPoUgjz3VXVFz8hKtDOMm5wEC')
  })
})
