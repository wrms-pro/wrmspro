/**
 * WRMS Pro's own business contact details, shown on the public site's
 * footers, legal pages and structured data. One place, so an address or email
 * change reaches every page at once.
 *
 * Not a workshop's details: the customer portal and documents show each
 * workshop's own address from its settings.
 */
export const COMPANY = {
  name: 'WRMS Pro',
  streetAddress: '100 George Street',
  addressLocality: 'Sydney',
  addressRegion: 'NSW',
  postalCode: '2000',
  addressCountry: 'AU',
  /** The address on one line, as shown in footers. */
  address: '100 George Street, Sydney NSW 2000, Australia',
  email: 'support@wrmspro.com.au',
} as const
