import { SITE_CONTACT } from './site-contact'

/**
 * WRMS Pro's own business contact details, backed by {@link SITE_CONTACT}.
 * Prefer importing `SITE_CONTACT` from `@/lib/site-contact` directly.
 *
 * Not a workshop's details: the customer portal and documents show each
 * workshop's own address from its settings.
 */
export const COMPANY = {
  name: SITE_CONTACT.companyName,
  streetAddress: SITE_CONTACT.address.streetAddress,
  addressLocality: SITE_CONTACT.address.addressLocality,
  addressRegion: SITE_CONTACT.address.addressRegion,
  postalCode: SITE_CONTACT.address.postalCode,
  addressCountry: SITE_CONTACT.address.addressCountry,
  /** The address on one line, as shown in footers. */
  address: SITE_CONTACT.address.singleLine,
  email: SITE_CONTACT.email,
  phone: SITE_CONTACT.phone,
  phoneHref: SITE_CONTACT.phoneHref,
} as const
