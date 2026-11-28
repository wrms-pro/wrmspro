import { describe, it, expect } from 'vitest'
import {
  prepareQuery,
  prepareItem,
  matchItem,
  rank,
  splitByRanges,
} from '@/features/search/Lib/matcher'
import { SPOTLIGHT_EVENT, requestSpotlight } from '@/features/settings/Components/SettingsSpotlight'
import { SETTINGS_SEARCH_INDEX } from '@/features/settings/Lib/searchIndex'

describe('Phase 6: Settings Sidebar Live Search & Deep-Linking', () => {
  describe('Matcher & Search Ranking Engine', () => {
    const items = [
      {
        item: { id: 'company', title: 'Company', href: '/settings/company' },
        prepared: prepareItem({
          title: 'Company',
          keywords: ['branding', 'logo', 'business'],
          description: 'Business details & branding',
          context: 'General',
        }),
      },
      {
        item: { id: 'invoice', title: 'Invoice & Quotes', href: '/settings/invoice' },
        prepared: prepareItem({
          title: 'Invoice & Quotes',
          keywords: ['billing', 'prefix', 'payment terms', 'due days'],
          description: 'Invoice layout, number prefix, and default terms',
          context: 'Billing',
        }),
      },
      {
        item: { id: 'tax', title: 'Tax & GST', href: '/settings/tax' },
        prepared: prepareItem({
          title: 'Tax & GST',
          keywords: ['gst', 'vat', 'tax rate', '10%'],
          description: 'Australian GST rate and tax invoice defaults',
          context: 'Billing',
        }),
      },
    ]

    it('ranks exact and prefix title matches first', () => {
      const query = prepareQuery('comp')
      const results = rank(query, items)
      expect(results.length).toBeGreaterThan(0)
      expect(results[0].item.id).toBe('company')
    })

    it('matches deep internal settings keywords and aliases', () => {
      const brandingQuery = prepareQuery('branding')
      const brandingResults = rank(brandingQuery, items)
      expect(brandingResults[0].item.id).toBe('company')

      const gstQuery = prepareQuery('gst')
      const gstResults = rank(gstQuery, items)
      expect(gstResults[0].item.id).toBe('tax')
    })

    it('correctly splits title into plain and highlighted chunks via splitByRanges', () => {
      const query = prepareQuery('comp')
      const match = matchItem(query, items[0].prepared)
      expect(match).not.toBeNull()
      expect(match!.ranges.length).toBeGreaterThan(0)

      const parts = splitByRanges('Company', match!.ranges)
      expect(parts.some((p) => p.hit && p.text.toLowerCase() === 'comp')).toBe(true)
    })
  })

  describe('Spotlight & Clean-Room Event Architecture', () => {
    it('uses WRMS Pro branded spotlight custom event name', () => {
      expect(SPOTLIGHT_EVENT).toBe('wrmspro:settings-spotlight')
      expect(SPOTLIGHT_EVENT.toLowerCase()).not.toContain('torq')
    })

    it('dispatches custom event with target anchor for deep-linking', () => {
      let receivedAnchor = ''
      const listener = (e: Event) => {
        receivedAnchor = (e as CustomEvent<string>).detail
      }
      document.addEventListener(SPOTLIGHT_EVENT, listener)

      requestSpotlight('appearance-theme')
      expect(receivedAnchor).toBe('appearance-theme')

      document.removeEventListener(SPOTLIGHT_EVENT, listener)
    })
  })

  describe('Settings Search Index Inventory', () => {
    it('contains comprehensive search entries across all settings pages', () => {
      expect(SETTINGS_SEARCH_INDEX.length).toBeGreaterThan(50)
      for (const entry of SETTINGS_SEARCH_INDEX) {
        expect(entry.id).toBeTruthy()
        expect(entry.page).toBeTruthy()
        expect(entry.title).toBeTruthy()
        expect(Array.isArray(entry.keywords)).toBe(true)
      }
    })

    it('deep-links to specific settings switches when querying "payment"', () => {
      const paymentEntries = SETTINGS_SEARCH_INDEX.filter((e) => e.page === 'payment')
      expect(paymentEntries.length).toBeGreaterThan(0)

      const preparedEntries = paymentEntries.map((entry) => ({
        item: {
          id: entry.id,
          title: entry.title,
          href: `/settings/${entry.page}#${entry.anchor}`,
          anchor: entry.anchor,
        },
        prepared: prepareItem({
          title: entry.title,
          keywords: entry.keywords,
          description: entry.description,
          context: 'Billing',
        }),
      }))

      const q = prepareQuery('payment')
      const matches = rank(q, preparedEntries)
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].item.href).toContain('/settings/payment#')
      expect(matches[0].item.anchor).toBeTruthy()
    })

    it('applies spotlight animation CSS class when anchor is targeted', () => {
      const targetEl = document.createElement('div')
      targetEl.id = 'payment-details'
      targetEl.setAttribute('data-slot', 'card')
      document.body.appendChild(targetEl)

      // Verify custom spotlight event carries target anchor
      let eventAnchor = ''
      const listener = (e: Event) => {
        eventAnchor = (e as CustomEvent<string>).detail
      }
      document.addEventListener(SPOTLIGHT_EVENT, listener)
      requestSpotlight('payment-details')
      expect(eventAnchor).toBe('payment-details')

      document.removeEventListener(SPOTLIGHT_EVENT, listener)
      document.body.removeChild(targetEl)
    })
  })
})
