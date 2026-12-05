import type { MetadataRoute } from 'next'
import { absoluteUrl } from '@/lib/seo'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/blog/', '/use-cases/'],
        disallow: [
          '/dashboard/',
          '/settings/',
          '/portal/',
          '/admin/',
          '/api/',
          '/share/invoice/',
          '/share/status-report/',
          '/api/public/share/invoice/',
          '/api/public/files/',
          '/auth/',
        ],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  }
}
