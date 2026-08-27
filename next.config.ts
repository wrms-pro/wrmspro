import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'
import {
  baseSecurityHeaders,
  contentSecurityPolicy,
  cspHeaderKey,
} from './src/lib/security-headers'

const withNextIntl = createNextIntlPlugin()

const nextConfig: NextConfig = {
  output: 'standalone',
  images: {
    remotePatterns: [],
  },
  allowedDevOrigins: ['10.0.0.217', '192.168.30.111'],
  experimental: {
    proxyClientMaxBodySize: '2gb',
  },
  async headers() {
    const isProduction = process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://') ?? false

    return [
      {
        // Everything. Until now these were set on one share route only, so the
        // authenticated app, the customer portal and every other share link
        // were served with no security headers at all.
        source: '/:path*',
        headers: baseSecurityHeaders({ isProduction }),
      },
      {
        // The content policy is scoped away from /api: the file-serving routes
        // send their own, far stricter, sandboxing CSP per response, and two
        // policies on one response is needless confusion.
        source: '/((?!api/).*)',
        headers: [
          {
            key: cspHeaderKey(process.env.CSP_ENFORCE === 'true'),
            value: contentSecurityPolicy({ posthogHost: process.env.POSTHOG_HOST }),
          },
        ],
      },
      {
        source: '/share/status-report/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive, nosnippet' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, private' },
        ],
      },
    ]
  },
  async rewrites() {
    return [
      // Old /api/files/ URLs stored in the DB before the protected/ restructure
      {
        source: '/api/files/:path*',
        destination: '/api/protected/files/:path*',
      },
    ]
  },
}

export default withNextIntl(nextConfig)
