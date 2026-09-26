import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'
import {
  baseSecurityHeaders,
  contentSecurityPolicy,
  cspHeaderKey,
  reportingEndpointsHeader,
  storageOrigins,
  uploadOrigins,
} from './src/lib/security-headers'
import { MARKETING_CACHE_CONTROL, MARKETING_HEADER_SOURCES } from './src/lib/public-cache'

const withNextIntl = createNextIntlPlugin()

const nextConfig: NextConfig = {
  output: 'standalone',
  // No `x-powered-by: Next.js` on every response: it tells a scanner which
  // framework (and so which advisories) to try, and nothing needs it.
  poweredByHeader: false,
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
  // The PDF renderer reads its fonts from disk at runtime by a computed path,
  // which file tracing cannot follow; without this the fonts are missing from
  // the standalone server and every PDF fails.
  outputFileTracingIncludes: {
    '*': ['./src/assets/fonts/*.ttf'],
  },
  outputFileTracingExcludes: {
    '*': [
      // Exclude ALL heavy rust engines, regardless of .node or Linux executable extensions
      'node_modules/@prisma/engines/**/*',
      'node_modules/.prisma/client/*.node',
      'node_modules/.prisma/client/libquery_engine-*',
      'node_modules/.prisma/client/query_engine-*',
      'node_modules/.prisma/client/schema-engine-*',

      // Exclude unused WASM compilers
      'node_modules/@prisma/client/runtime/*mysql*',
      'node_modules/@prisma/client/runtime/*sqlite*',
      'node_modules/@prisma/client/runtime/*sqlserver*',
      'node_modules/@prisma/client/runtime/*cockroachdb*',

      // Keep existing exclusions
      'node_modules/typescript/**/*',
      'node_modules/prettier/**/*',
      'node_modules/eslint/**/*',
      'node_modules/@swc/core/**/*',
      'node_modules/@next/swc-*/**/*',
    ],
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
            value: contentSecurityPolicy({
              posthogHost: process.env.POSTHOG_HOST,
              storageOrigins: storageOrigins(process.env),
              uploadOrigins: uploadOrigins(process.env),
            }),
          },
          reportingEndpointsHeader(),
        ],
      },
      // Marketing pages are the same for every visitor, so let CloudFront keep
      // them. See src/lib/public-cache.ts for why this is safe and what it
      // measured before.
      ...MARKETING_HEADER_SOURCES.map((source) => ({
        source,
        headers: [{ key: 'Cache-Control', value: MARKETING_CACHE_CONTROL }],
      })),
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
