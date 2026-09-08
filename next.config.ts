import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'
import {
  baseSecurityHeaders,
  contentSecurityPolicy,
  cspHeaderKey,
} from './src/lib/security-headers'

const withNextIntl = createNextIntlPlugin()

const nextConfig: NextConfig = {
  env: {
    DATABASE_URL: process.env.DATABASE_URL,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_STARTER_PRICE_ID: process.env.STRIPE_STARTER_PRICE_ID,
    STRIPE_SMALL_PRICE_ID: process.env.STRIPE_SMALL_PRICE_ID,
    STRIPE_TEAM_PRICE_ID: process.env.STRIPE_TEAM_PRICE_ID,
    STRIPE_LARGE_PRICE_ID: process.env.STRIPE_LARGE_PRICE_ID,
    STRIPE_EXTRA_USER_PRICE_ID: process.env.STRIPE_EXTRA_USER_PRICE_ID,
    STRIPE_SMS_PRICE_ID: process.env.STRIPE_SMS_PRICE_ID,
    S3_BUCKET_NAME: process.env.S3_BUCKET_NAME,
    S3_REGION: process.env.S3_REGION,
    STORAGE_DRIVER: process.env.STORAGE_DRIVER,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    remotePatterns: [],
  },
  allowedDevOrigins: ['10.0.0.217', '192.168.30.111'],
  serverExternalPackages: ['pg', '@prisma/adapter-pg', 'bcrypt'],
  experimental: {
    proxyClientMaxBodySize: '2gb',
    // Pinned to Next's own default rather than left to it.
    //
    // 216 of the 257 `z.string()` fields across the feature schemas carry no
    // `.max()`, so nothing in the application layer stops a caller posting a
    // very long name, description or note straight into a Postgres TEXT
    // column. What actually bounds that today is this limit -- a framework
    // default that nobody chose, that no comment mentions, and that a future
    // Next release could change without anyone here noticing.
    //
    // Setting it makes the bound a decision. It does not change behaviour: 1mb
    // is what was already in force.
    //
    // The per-field limits are still worth adding, and are not guessed at here
    // -- "how long may a part description be?" is a question for the workshop,
    // not for me.
    serverActions: {
      bodySizeLimit: '1mb',
    },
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
