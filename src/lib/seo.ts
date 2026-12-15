/**
 * Site-level SEO helpers.
 *
 * Canonical host
 * --------------
 * Everything here is derived from NEXT_PUBLIC_APP_URL, normalised to drop a
 * trailing slash, because a canonical URL and an origin never carry one and
 * Google treats `/page` and `/page/` as separate URLs.
 *
 * Note for this deployment specifically: NEXT_PUBLIC_APP_URL is currently the
 * apex (wrmspro.com.au) while the site is served on www -- the apex 302s
 * there. That makes every canonical point at a URL that redirects, which is a
 * wasted hop for crawlers and splits signals between two hostnames. Setting
 * the variable to the host that actually serves the site fixes it everywhere
 * at once; nothing in this file needs to change.
 */

import { generatedEnv } from './env'
import { SITE_CONTACT } from '@/lib/site-contact'

const RAW_SITE_URL =
  process.env.NEXT_PUBLIC_APP_URL || generatedEnv.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

export const SITE_URL = RAW_SITE_URL.replace(/\/+$/, '')

export const SITE_NAME = 'WRMS Pro'
export const SITE_TAGLINE = 'Workshop Repair Management Software'

export const SITE_DESCRIPTION =
  'Workshop management software for automotive service businesses. Work orders, invoicing, quotes, customers, vehicle history, parts and scheduling in one system.'

/** Absolute URL for a path. Canonicals and structured data must be absolute. */
/**
 * The social preview image. A page that sets its own `openGraph` replaces the
 * root layout's whole object, image included, so each one lists this again --
 * otherwise a link to it shared on social media shows no picture.
 */
export const DEFAULT_OG_IMAGE = {
  url: '/images/wrms_opengraph.png',
  width: 1200,
  height: 630,
  alt: 'WRMS Pro - workshop management software',
}

export function absoluteUrl(path = '/'): string {
  if (path.startsWith('http')) return path
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`
}

/**
 * JSON-LD is emitted as a plain script tag rather than through a component
 * library so it renders in the server payload, where crawlers see it without
 * executing anything.
 */
export function jsonLd(data: Record<string, unknown>): string {
  // Escaping `<` prevents a string in the data from closing the script tag.
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

export function organizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': absoluteUrl('/#organization'),
    name: SITE_NAME,
    url: SITE_URL,
    logo: {
      '@type': 'ImageObject',
      url: absoluteUrl('/icons/icon-512.png'),
      width: 512,
      height: 512,
    },
    description: SITE_DESCRIPTION,
    email: SITE_CONTACT.email,
    telephone: SITE_CONTACT.telephoneE164,
    areaServed: {
      '@type': 'Country',
      name: 'Australia',
    },
    address: {
      '@type': 'PostalAddress',
      streetAddress: SITE_CONTACT.address.streetAddress,
      addressLocality: SITE_CONTACT.address.addressLocality,
      addressRegion: SITE_CONTACT.address.addressRegion,
      postalCode: SITE_CONTACT.address.postalCode,
      addressCountry: SITE_CONTACT.address.addressCountry,
    },
  }
}

export function websiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': absoluteUrl('/#website'),
    url: SITE_URL,
    name: SITE_NAME,
    description: SITE_DESCRIPTION,
    publisher: { '@id': absoluteUrl('/#organization') },
  }
}

/**
 * SoftwareApplication rather than Product: this is software accessed over the
 * web, and the type carries the fields Google actually understands for it.
 *
 * No `aggregateRating` and no `review`. Review markup requires real reviews
 * from real people; inventing them is both a Google structured-data penalty
 * and a lie to whoever reads the result.
 */
export function softwareSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': absoluteUrl('/#software'),
    name: SITE_NAME,
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'Workshop Management Software',
    operatingSystem: 'Web browser, iOS, Android',
    url: SITE_URL,
    inLanguage: 'en-AU',
    description:
      'Streamline your auto repair shop with WRMS Pro. Australian workshop management software with GST-compliant invoicing, vehicle history, and job card tracking.',
    publisher: { '@id': absoluteUrl('/#organization') },
    offers: {
      '@type': 'AggregateOffer',
      lowPrice: '68',
      highPrice: '250',
      offerCount: '4',
      priceCurrency: 'AUD',
      availability: 'https://schema.org/InStock',
    },
    areaServed: {
      '@type': 'Country',
      name: 'Australia',
    },
    featureList: [
      'Work order management built for Australian bays',
      'GST-compliant invoicing and quotes',
      'Customer and vehicle records connected to Rego and VIN',
      'Parts and inventory control with barcode scanning',
      'Workshop scheduling and bay calendar',
      'Customer portal with quote approval',
      '75-point vehicle inspections with photos',
      'Australian Consumer Law (ACL) statutory warranty tracking',
      'Tire hotel seasonal storage management',
    ],
  }
}

export function localBusinessSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'AutomotiveBusiness',
    '@id': absoluteUrl('/#business'),
    name: SITE_NAME,
    url: SITE_URL,
    logo: absoluteUrl('/icons/icon-512.png'),
    image: absoluteUrl('/images/wrms_opengraph.png'),
    description:
      'Australian workshop management software. Work orders, invoicing, and digital inspections built for Australian workshops. GST-compliant and ACL-ready.',
    priceRange: '$$',
    currenciesAccepted: 'AUD',
    paymentAccepted: 'Credit Card, Direct Debit',
    areaServed: {
      '@type': 'Country',
      name: 'Australia',
    },
    address: {
      '@type': 'PostalAddress',
      streetAddress: SITE_CONTACT.address.streetAddress,
      addressLocality: SITE_CONTACT.address.addressLocality,
      addressRegion: SITE_CONTACT.address.addressRegion,
      postalCode: SITE_CONTACT.address.postalCode,
      addressCountry: SITE_CONTACT.address.addressCountry,
    },
    email: SITE_CONTACT.email,
    telephone: SITE_CONTACT.telephoneE164,
  }
}

export function useCaseArticleSchema(useCase: {
  title: string
  description: string
  slug: string
  image: string
}) {
  const url = absoluteUrl(`/use-cases/${useCase.slug}`)
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: useCase.title,
    description: useCase.description,
    url,
    image: absoluteUrl(useCase.image),
    inLanguage: 'en-AU',
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    author: { '@id': absoluteUrl('/#organization') },
    publisher: { '@id': absoluteUrl('/#organization') },
  }
}

export function faqSchema(faqs: ReadonlyArray<{ q: string; a: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  }
}

export function breadcrumbSchema(trail: ReadonlyArray<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  }
}

export function articleSchema(post: {
  title: string
  description: string
  slug: string
  publishedAt: string
  updatedAt?: string
  author: string
  coverImage?: string
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.description,
    url: absoluteUrl(`/blog/${post.slug}`),
    image: post.coverImage
      ? absoluteUrl(post.coverImage)
      : absoluteUrl('/images/wrms_opengraph.png'),
    mainEntityOfPage: { '@type': 'WebPage', '@id': absoluteUrl(`/blog/${post.slug}`) },
    datePublished: post.publishedAt,
    dateModified: post.updatedAt ?? post.publishedAt,
    author: { '@type': 'Person', name: post.author },
    publisher: { '@id': absoluteUrl('/#organization') },
  }
}
