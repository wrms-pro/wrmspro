import type { Metadata, Viewport } from 'next'
import { MarketingAnalytics } from '@/components/marketing-analytics'
import { Suspense } from 'react'
import { Plus_Jakarta_Sans } from 'next/font/google'
import localFont from 'next/font/local'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { ROOT_CLIENT_NAMESPACES, pickMessages } from '@/i18n/client-messages'
import { Toaster } from '@/components/ui/sonner'

import { ThemeProvider } from '@/components/theme-provider'
import { QueryProvider } from '@/lib/query-provider'
import { GlassModal } from '@/components/glass-modal'
import { TooltipProvider } from '@/components/ui/tooltip'
import { PWAServiceWorker } from '@/components/pwa-service-worker'
import { PostHogProvider } from '@/components/posthog-provider'
import { isCloudMode } from '@/lib/features'
import { isDemoMode } from '@/lib/demo'
import { DemoBanner } from '@/components/demo-banner'
import { DemoReadOnlyProvider } from '@/components/demo-readonly-provider'
import { BannerSlotProvider } from '@/components/banner-slot'
import { ConnectionStatus } from '@/components/connection-status'
import { NavigationProgress } from '@/components/navigation-progress'
import Script from 'next/script'
import './globals.css'
import './fonts.css'

const jakartaSans = Plus_Jakarta_Sans({
  variable: '--font-geist-sans',
  subsets: ['latin', 'latin-ext'],
  weight: ['300', '400', '500', '600', '700', '800'],
  display: 'swap',
})

// Bundled rather than fetched from Google at build time. For this family
// Google serves font URLs carrying `&` in their query string, which Next
// 16.3.6's Turbopack font loader cannot parse -- the Amplify build failed on
// it. The latin subset covers what the mono face is used for (codes, numbers);
// anything else falls back to the system monospace in the stack.
const jetbrainsMono = localFont({
  src: '../../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
  variable: '--font-geist-mono',
  weight: '100 800',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://wrmspro.com.au'),
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'WRMS Pro',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
  // Google Search Console. The HTML file at
  // public/google005968f06e1c2505.html covers the same check; Google asks
  // that whichever method verified the property stays in place afterwards,
  // so both are kept.
  verification: {
    google: 'HsKXeVp7b-P83ROZ_Q9lvBXa3fv-2O4pIkwmC0PRGEY',
  },
  title: {
    default: 'WRMS Pro | #1 Workshop Management Software in Australia',
    template: '%s | WRMS Pro',
  },
  description:
    'Streamline your auto repair shop with WRMS Pro. Work orders, invoicing, and digital inspections built for Australian workshops. GST-compliant and ACL-ready.',
  keywords: [
    'auto repair software Australia',
    'workshop management system',
    'mechanic software Sydney',
    'workshop management software',
    'automotive workshop software Australia',
    'mechanic workshop software',
    'car service software Australia',
    'invoicing software for mechanics Australia',
    'digital vehicle inspections Australia',
    'GST compliant workshop software',
    'repair shop software',
  ],
  authors: [{ name: 'WRMS Pro' }],
  creator: 'WRMS Pro',
  openGraph: {
    type: 'website',
    // Australia is the primary market; the English copy is Australian English.
    locale: 'en_AU',
    siteName: 'WRMS Pro',
    title: 'WRMS Pro | #1 Workshop Management Software in Australia',
    description:
      'Streamline your auto repair shop with WRMS Pro. Work orders, invoicing, and digital inspections built for Australian workshops. GST-compliant and ACL-ready.',
    images: [
      {
        url: '/images/wrms_opengraph.png',
        width: 1200,
        height: 630,
        alt: 'WRMS Pro | #1 Workshop Management Software in Australia',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'WRMS Pro | #1 Workshop Management Software in Australia',
    description:
      'Workshop management software for automotive service businesses. Manage work orders, invoices, customers, inventory, and vehicle service history.',
    images: ['/images/wrms_opengraph.png'],
  },
}

/**
 * `viewportFit: 'cover'` is what makes `env(safe-area-inset-*)` non-zero on
 * an iPhone. The mobile bottom nav and the toasts already pad by it; without
 * this declaration both resolved to zero and sat under the home indicator.
 *
 * theme-color here is the light default; the ThemeProvider rewrites it when
 * the theme changes, so the browser chrome follows the app rather than the OS.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#fbfbfc',
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const locale = await getLocale()
  // Only what the shell's own client components read. Each route group
  // provides the namespaces its pages need -- see src/i18n/client-messages.ts.
  const messages = pickMessages(await getMessages(), ROOT_CLIENT_NAMESPACES)
  // Nothing here reads the request beyond the locale, on purpose. The platform
  // broadcast used to be fetched at this level, which put a database read and
  // a headers() call on the path of every page in the app -- including the
  // marketing pages, which are now cached at the edge and must not depend on
  // anything per-request. The banner lives in the two layouts that want it:
  // the authenticated app and the sign-in flow.

  return (
    // `en` is served as Australian English (spelling, GST, rego): say so, so
    // search engines and screen readers get the right language variant.
    <html lang={locale === 'en' ? 'en-AU' : locale} translate="no" suppressHydrationWarning>
      <head>
        <meta name="google" content="notranslate" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <Script
          id="theme-script"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var c=document.documentElement.classList;var p=location.pathname;if(p.indexOf('/share/')===0||p.indexOf('/portal')===0){c.add('light');return}var t=localStorage.getItem('wrmspro-theme')||localStorage.getItem('WRMS Pro-theme')||localStorage.getItem('wrms-theme')||'system';if(t==='system'||!t){var d=window.matchMedia('(prefers-color-scheme: dark)').matches;c.add(d?'dark':'light')}else if(t==='dark'||t==='light'){c.add(t)}else{var lightPresets=['graphite','ocean','forest'];var isLight=lightPresets.indexOf(t)!==-1;c.add(isLight?'light':'dark');c.add('theme-'+t)}var f=localStorage.getItem('wrmspro-font')||localStorage.getItem('wrms-font');if(f&&f!=='default'){c.add('font-set-'+f)}}catch(e){c.add('light')}})()`,
          }}
        />
        {/* Chrome fires `beforeinstallprompt` once, as soon as it has read the
            manifest and the service worker -- routinely before React has
            hydrated. A listener bound inside a component effect misses it, and
            the install entry then never appears for the rest of the session.
            This runs before anything else on the page and parks the event for
            `useInstallPrompt` to pick up whenever it mounts. */}
        <Script
          id="pwa-install-capture"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(){var w=window;w.__wrmsInstall={prompt:null,installed:false};function n(){w.dispatchEvent(new Event('wrms:installstate'))}w.addEventListener('beforeinstallprompt',function(e){e.preventDefault();w.__wrmsInstall.prompt=e;n()});w.addEventListener('appinstalled',function(){w.__wrmsInstall.prompt=null;w.__wrmsInstall.installed=true;n()})})()`,
          }}
        />
      </head>
      <body
        className={`${jakartaSans.variable} ${jetbrainsMono.variable} font-sans antialiased`}
        suppressHydrationWarning
      >
        {/* Google Analytics: marketing pages only -- see MarketingAnalytics. */}
        <MarketingAnalytics />
        <PostHogProvider
          enabled={isCloudMode() || isDemoMode}
          posthogKey={process.env.POSTHOG_KEY}
          posthogHost={process.env.POSTHOG_HOST}
        >
          <NextIntlClientProvider messages={messages}>
            <ThemeProvider defaultTheme="light">
              <QueryProvider>
                <TooltipProvider>
                  <DemoReadOnlyProvider>
                    {/* One strip at a time. These used to render independently
                        in three layouts, so a notice and a new-version note
                        pushed the app down by two bars at once. */}
                    <ConnectionStatus />
                    <Suspense fallback={null}>
                      <NavigationProgress />
                    </Suspense>
                    <BannerSlotProvider>
                      <DemoBanner isDemo={isDemoMode} />
                      {children}
                    </BannerSlotProvider>
                    <GlassModal />
                    {/* Centred at the bottom, and lifted clear of the mobile
                        bottom nav so a toast never lands on the tab bar. */}
                    <Toaster
                      richColors
                      position="bottom-center"
                      mobileOffset={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom))' }}
                    />
                    <PWAServiceWorker />
                  </DemoReadOnlyProvider>
                </TooltipProvider>
              </QueryProvider>
            </ThemeProvider>
          </NextIntlClientProvider>
        </PostHogProvider>
      </body>
    </html>
  )
}
