/**
 * WRMS Pro's centralised public contact and support details.
 *
 * Single source of truth for the Contact page, public site footers, legal
 * pages, documentation feedback, default platform support recipient, and
 * structured JSON-LD metadata.
 *
 * Not a workshop's details: the customer portal and customer-facing workshop
 * documents render each workshop's own contact settings instead.
 */
export const SITE_CONTACT = {
  companyName: 'WRMS Pro',
  email: 'support@wrmspro.com.au',
  phone: '0434 930 437',
  phoneHref: 'tel:+61434930437',
  telephoneE164: '+61434930437',
  address: {
    line1: '100 George Street',
    line2: 'Sydney NSW 2000, Australia',
    streetAddress: '100 George Street',
    addressLocality: 'Sydney',
    addressRegion: 'NSW',
    postalCode: '2000',
    addressCountry: 'AU',
    singleLine: '100 George Street, Sydney NSW 2000, Australia',
  },
  hours: {
    days: 'Monday – Friday',
    start: '8:00 AM',
    end: '5:00 PM',
    shortSummary: 'Mon–Fri, 8:00 AM – 5:00 PM',
  },
  timezoneLabel: 'AEST/AEDT (Australia/Sydney)',
} as const
