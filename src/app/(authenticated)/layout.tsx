import { redirect } from 'next/navigation'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'

import { releaseNotesUrl } from '@/lib/external-links'
import { AppSidebar } from '@/components/app-sidebar'
import { FeatureHintProvider } from '@/components/feature-hint'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { cookies, headers } from 'next/headers'
import { SearchCommand } from '@/features/search/Components/SearchCommand'
import { NotificationInitializer } from '@/features/notifications/Components/NotificationInitializer'
import { ConfirmProvider } from '@/components/confirm-dialog'
import { getLayoutData } from '@/lib/get-layout-data'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { parseHintIds } from '@/features/settings/Lib/featureHints'
import {
  getFeatures,
  getSubscriptionForOrg,
  isCloudMode,
  planForSubscription,
  PLAN_FEATURES,
} from '@/lib/features'
import { WhiteLabelCtaProvider } from '@/components/white-label-cta-context'
import { DateSettingsProvider } from '@/components/date-settings-context'
import { UpdateBanner } from '@/components/update-banner'
import { BroadcastLive } from '@/components/broadcast-live'
import { CurrencySettingsProvider } from '@/components/currency-settings-context'
import { getCachedMembership } from '@/lib/cached-session'
import { hasPermission, PermissionAction, PermissionSubject } from '@/lib/permissions'
import { OnlineTracker } from '@/components/online-tracker'
import { InstallBanner } from '@/components/pwa-install-prompt'
import { MobileBottomNav } from '@/components/mobile-bottom-nav'
import { SupportBubble } from '@/features/support/Components/SupportBubble'
import { isSupportEnabled } from '@/lib/support'
import { ServiceTypeProvider } from '@/components/service-type-context'
import { LicenseExpiryProvider } from '@/components/license-expiry-context'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { isDemoMode } from '@/lib/demo'
import { isTireHotelEnabled } from '@/features/tire-hotel/Lib/tireHotelSettings'
import { BroadcastBanner } from '@/components/broadcast-banner'
import { getBroadcast } from '@/lib/broadcast'
import { TimezoneBackfill } from '@/components/timezone-backfill'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [data, cookieStore, headersList, messages] = await Promise.all([
    getLayoutData(),
    cookies(),
    headers(),
    // The app proper reads nearly every namespace from client components, and
    // several build keys at runtime, so it gets the whole catalogue. The root
    // layout ships only `common`; this is where the rest arrives.
    getMessages(),
  ])
  // Render the sidebar in its saved state from the first paint: without this
  // the server always renders it expanded, and collapsed-sidebar users get a
  // ~300px layout shift after hydration (which also mismeasured the
  // dashboard grid).
  const sidebarOpen = cookieStore.get('sidebar_state')?.value !== 'false'
  const pathname = headersList.get('x-pathname') || ''

  if (data.status === 'unauthenticated') {
    redirect('/auth/sign-in')
  }
  // A signed-in user with no workshop belongs in onboarding, which lives under
  // (public) and so is never served by this layout -- there is nothing here
  // for them to see. getLayoutData only returns this for non-super-admins.
  if (data.status === 'no-organization') {
    redirect('/onboarding')
  }
  // From here `data.status === 'ok'`. An empty organizationId now means a super
  // admin with no workshop of their own: the admin area is theirs and nothing
  // else is, so anything outside it goes there rather than to onboarding
  // (which would send them straight back -- the loop this used to have).
  if (!data.organizationId && !pathname.startsWith('/admin')) {
    redirect('/admin')
  }

  // Null for that super admin on /admin.
  const organizationId = data.organizationId || null

  const isOwnerOrAdmin =
    data.role === 'owner' || data.role === 'admin' || data.role === 'super_admin'

  // STRICT SAAS REQUIREMENT: No free tier. Redirect to billing if trial
  // expired/no active sub -- unless they are already trying to manage their
  // billing/account.
  const enforcePaywall =
    isCloudMode() &&
    !!organizationId &&
    !pathname.startsWith('/settings') &&
    !pathname.startsWith('/auth')

  // Everything below is independent of everything else, so it goes to the
  // database as one wave rather than a queue. This layout used to await nine
  // reads in sequence on every navigation; from Lambda to RDS each one is a
  // round trip, and several were transactions of their own.
  //
  // The workshop's settings are read in a single query: feature hints (so a
  // hint dismissed months ago never flashes up before the client can suppress
  // it) together with the licence keys the expiry banner needs.
  const [
    verificationSetting,
    features,
    subscription,
    supportEnabled,
    tireHotelEnabled,
    tenantSettings,
    membership,
    broadcast,
  ] = await Promise.all([
    // Email verification is required only if the platform says so, and super
    // admins bypass it.
    !data.isSuperAdmin && !data.emailVerified
      ? db.systemSetting.findUnique({
          where: { key: 'email.verificationRequired' },
          select: { value: true },
        })
      : null,
    organizationId ? getFeatures(organizationId) : PLAN_FEATURES.free,
    // Shares a round trip with getFeatures via React's cache().
    enforcePaywall && organizationId ? getSubscriptionForOrg(organizationId) : null,
    // Cloud only, and off until a platform admin turns it on. Resolved here so
    // the widget's code never reaches a self-hosted install's page.
    isSupportEnabled(),
    // Tire hotel is opt-in, so the nav entry only exists once a workshop has
    // switched the module on.
    organizationId ? isTireHotelEnabled(organizationId) : false,
    organizationId
      ? withTenant(organizationId, (tx) =>
          tx.appSetting.findMany({
            where: {
              organizationId,
              key: {
                in: [
                  SETTING_KEYS.FEATURE_HINTS_SEEN,
                  SETTING_KEYS.FEATURE_HINTS_PENDING,
                  'license.expiresAt',
                  'license.valid',
                  'license.expiryDismissed',
                ],
              },
            },
            select: { key: true, value: true },
          })
        )
      : [],
    // Only members need their permissions resolved for sidebar visibility;
    // owners and admins see everything.
    isOwnerOrAdmin ? null : getCachedMembership(data.userId),
    getBroadcast(),
  ])

  if (verificationSetting?.value === 'true') {
    redirect('/auth/verify-email')
  }

  if (enforcePaywall && planForSubscription(subscription) === 'free') {
    // /settings/subscription is the upgrade page. This sent people to
    // /settings/billing, which does not exist: a lapsed trial landed on a 404
    // inside the settings shell with no way to the page that takes payment.
    redirect('/settings/subscription')
  }

  const showWhiteLabelCta = !isCloudMode() && !features.brandingRemoved && !isDemoMode

  const settingValues = new Map(tenantSettings.map((row) => [row.key, row.value]))
  const seenHints = parseHintIds(settingValues.get(SETTING_KEYS.FEATURE_HINTS_SEEN))
  const pendingHints = parseHintIds(settingValues.get(SETTING_KEYS.FEATURE_HINTS_PENDING))

  // Determine which subjects the user can access (for sidebar visibility).
  // Members without a custom role have full access.
  const allSubjects = Object.values(PermissionSubject)
  let visibleSubjects: string[] = allSubjects
  if (!isOwnerOrAdmin && membership?.roleId) {
    const userPermissions = membership.customRole?.permissions ?? []
    visibleSubjects = allSubjects.filter((subject) =>
      hasPermission(userPermissions, {
        action: PermissionAction.READ,
        subject: subject as PermissionSubject,
      })
    )
  }

  // Check license expiry (only for admin/owner with white-label)
  let daysUntilExpiry: number | null = null
  let licenseExpiryDismissed = false
  if (isOwnerOrAdmin && features.brandingRemoved && organizationId) {
    const expiresAt = settingValues.get('license.expiresAt')
    const isValid = settingValues.get('license.valid')
    licenseExpiryDismissed = settingValues.get('license.expiryDismissed') === 'true'
    if (expiresAt && isValid === 'true') {
      const diff = new Date(expiresAt).getTime() - Date.now()
      daysUntilExpiry = Math.ceil(diff / (1000 * 60 * 60 * 24))
    }
  }

  return (
    <NextIntlClientProvider messages={messages}>
    <ServiceTypeProvider serviceType={data.serviceType}>
      <LicenseExpiryProvider daysUntilExpiry={daysUntilExpiry} dismissed={licenseExpiryDismissed}>
        <WhiteLabelCtaProvider show={showWhiteLabelCta}>
          {/* Accent line along the very top of the viewport — the card hairline at
        page scale: primary on the left, gone by the far edge. Marks where the
        app begins against the browser chrome. */}
          <div
            aria-hidden
            className="pointer-events-none fixed inset-x-0 top-0 z-50 h-px bg-linear-to-r from-brand via-brand/35 to-transparent"
          />
          {/* Watches for a notice posted while this page is already open. Here
              rather than beside the banner because the socket authenticates on
              the session cookie, which the sign-in page does not have. */}
          <BroadcastBanner broadcast={broadcast} />
          <BroadcastLive />
          {/* The demo banner already occupies the header, and demo image tags
        (demo-abc1234) are not versions a visitor should be notified about. */}
          {!isDemoMode && (
            <UpdateBanner
              currentVersion={process.env.APP_VERSION || 'development'}
              lastSeenVersion={data.lastSeenVersion}
              releaseNotesUrl={
                releaseNotesUrl()
              }
            />
          )}
          <SidebarProvider
            defaultOpen={sidebarOpen}
            style={
              {
                '--sidebar-width': '19rem',
              } as React.CSSProperties
            }
          >
            <DateSettingsProvider
              dateFormat={data.dateFormat}
              timeFormat={data.timeFormat}
              timezone={data.timezone}
              weekStartDay={data.weekStartDay}
            >
              <CurrencySettingsProvider
                currencyCode={data.currencyCode}
                currencyFormat={data.currencyFormat}
              >
                <ConfirmProvider>
                  <FeatureHintProvider initialSeen={seenHints} pending={pendingHints}>
                    <AppSidebar
                      companyLogo={data.companyLogo}
                      organizations={data.organizations}
                      activeOrgId={data.organizationId}
                      isSuperAdmin={data.isSuperAdmin}
                      features={features}
                      tireHotelEnabled={tireHotelEnabled}
                      visibleSubjects={visibleSubjects}
                      isAdminOrOwner={isOwnerOrAdmin}
                    />
                    <SidebarInset>
                      {/* A flex column with a real height, so the `flex-1` every
                          page already writes on its wrapper actually resolves.
                          Without it a page that wants to fill the window (the
                          work board's week timeline) stopped at its content and
                          left the rest of the screen blank. */}
                      {/* Clears the mobile bottom nav, including the home-indicator
                          inset it sits on; pages that pin their own height use
                          the same figure (see settings/layout.tsx). */}
                      <div className="flex min-h-0 flex-1 flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
                        {children}
                      </div>
                    </SidebarInset>
                    <SearchCommand />
                    {isOwnerOrAdmin && <NotificationInitializer />}
                    <OnlineTracker />
                    {/* A workshop with no time zone gets the browser's, once. */}
                    {organizationId && !data.timezone && <TimezoneBackfill />}
                    <InstallBanner />
                  </FeatureHintProvider>
                </ConfirmProvider>
              </CurrencySettingsProvider>
            </DateSettingsProvider>
          </SidebarProvider>
          <MobileBottomNav isSuperAdmin={data.isSuperAdmin} tireHotelEnabled={tireHotelEnabled} />
          {supportEnabled && <SupportBubble />}
        </WhiteLabelCtaProvider>
      </LicenseExpiryProvider>
    </ServiceTypeProvider>
    </NextIntlClientProvider>
  )
}
