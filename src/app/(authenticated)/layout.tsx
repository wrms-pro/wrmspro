import { redirect } from 'next/navigation'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'

import { releaseNotesUrl } from '@/lib/external-links'
import { AppSidebar } from '@/components/app-sidebar'
import { FeatureHintProvider } from '@/components/feature-hint'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { cookies, headers } from 'next/headers'
import { SearchCommand } from '@/features/search/Components/SearchCommand'
import { ShortcutsProvider } from '@/features/shortcuts/Components/ShortcutsProvider'
import { NotificationInitializer } from '@/features/notifications/Components/NotificationInitializer'
import { ConfirmProvider } from '@/components/confirm-dialog'
import { getLayoutData } from '@/lib/get-layout-data'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { parseHintIds } from '@/features/settings/Lib/featureHints'
import {
  downgradeExpiredSubscription,
  getFeatures,
  getSubscriptionForOrg,
  isCloudMode,
  planForSubscription,
  PLAN_FEATURES,
} from '@/lib/features'
import { UpdateBanner } from '@/components/update-banner'
import { BroadcastLive } from '@/components/broadcast-live'
import { CurrencySettingsProvider } from '@/components/currency-settings-context'
import { getCachedMembership } from '@/lib/cached-session'
import {
  isBloggerRole,
  PermissionAction,
  PermissionSubject,
  resolveAuthorization,
} from '@/lib/permissions'
import { OnlineTracker } from '@/components/online-tracker'
import { InstallBanner } from '@/components/pwa-install-prompt'
import { MobileBottomNav } from '@/components/mobile-bottom-nav'
import { SupportBubble } from '@/features/support/Components/SupportBubble'
import { isSupportEnabled } from '@/lib/support'
import { ServiceTypeProvider } from '@/components/service-type-context'
import { isDemoMode } from '@/lib/demo'
import { isTireHotelEnabled } from '@/features/tire-hotel/Lib/tireHotelSettings'
import { BroadcastBanner } from '@/components/broadcast-banner'
import { getBroadcast } from '@/lib/broadcast'
import { TimezoneBackfill } from '@/components/timezone-backfill'
import { DateSettingsProvider } from '@/components/date-settings-context'
import { SubscriptionExpiredBanner } from '@/components/subscription-expired-banner'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [data, cookieStore, headersList, messages, supportEnabled, broadcast] = await Promise.all([
    getLayoutData(),
    cookies(),
    headers(),
    // The app proper reads nearly every namespace from client components, and
    // several build keys at runtime, so it gets the whole catalogue. The root
    // layout ships only `common`; this is where the rest arrives.
    getMessages(),
    // Neither depends on who is signed in, so they go out with the session
    // lookup rather than after it.
    isSupportEnabled(),
    getBroadcast(),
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

  // Check subscription entitlement status
  const checkSubscription = isCloudMode() && !!organizationId
  const [verificationSetting, features, subscription, tireHotelEnabled, membership] =
    await Promise.all([
      // email verification is mandatory
      !data.isSuperAdmin && !data.emailVerified ? { value: 'true' } : null,
      organizationId ? getFeatures(organizationId) : PLAN_FEATURES.free,
      // Shares a round trip with getFeatures via React's cache().
      checkSubscription && organizationId ? getSubscriptionForOrg(organizationId) : null,
      // Tire hotel is opt-in, so the nav entry only exists once a workshop has
      // switched the module on.
      organizationId ? isTireHotelEnabled(organizationId) : false,
      // Only members need their permissions resolved for sidebar visibility;
      // owners and admins see everything.
      isOwnerOrAdmin ? null : getCachedMembership(data.userId),
    ])

  if (verificationSetting?.value === 'true') {
    redirect('/auth/verify-email')
  }

  const isSubscriptionExpired =
    checkSubscription && !data.isSuperAdmin && planForSubscription(subscription) === 'free'

  // If a 14-day trial has expired, automatically downgrade the subscription in DB
  // to status: 'canceled', planId: 'plan_free', and license.plan: 'free'.
  if (
    isSubscriptionExpired &&
    subscription &&
    organizationId &&
    (subscription.status === 'trialing' ||
      (subscription.currentPeriodEnd != null && new Date() > subscription.currentPeriodEnd))
  ) {
    try {
      await downgradeExpiredSubscription(subscription.id, organizationId)
    } catch {
      // Best-effort database downgrade before redirecting
    }
  }

  // If subscription has expired without a paid plan, redirect all operational routes
  // to /settings/subscription so the workshop cannot continue operating without subscribing.
  // Settings and auth routes remain accessible for plan selection, billing and account management.
  if (isSubscriptionExpired && !pathname.startsWith('/settings') && !pathname.startsWith('/auth')) {
    redirect('/settings/subscription')
  }

  // Enforce Blogger role isolation: a staff member assigned dedicated Blogger role
  // is strictly isolated to the Blog module and blocked from all core workshop routes.
  if (isBloggerRole(membership)) {
    if (!pathname.startsWith('/admin/blog') && !pathname.startsWith('/api/blog')) {
      redirect('/admin/blog')
    }
  }

  // Feature hints and licence keys come from getLayoutData's settings query,
  // so the layout no longer opens a second transaction for them.
  const settingValues = data.layoutSettings
  const seenHints = parseHintIds(settingValues.get(SETTING_KEYS.FEATURE_HINTS_SEEN))
  const pendingHints = parseHintIds(settingValues.get(SETTING_KEYS.FEATURE_HINTS_PENDING))

  // Which subjects the sidebar shows: exactly what the actions behind them
  // would allow, decided by the same `resolveAuthorization`. A member with no
  // role sees nothing until one is assigned (UNASSIGNED_MEMBER_ACCESS).
  const allSubjects = Object.values(PermissionSubject)
  const visibleSubjects: string[] = isOwnerOrAdmin
    ? allSubjects
    : allSubjects.filter(
        (subject) =>
          resolveAuthorization(membership, [{ action: PermissionAction.READ, subject }]).allowed
      )

  return (
    <NextIntlClientProvider messages={messages}>
      <ServiceTypeProvider serviceType={data.serviceType}>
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
            releaseNotesUrl={releaseNotesUrl()}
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
                  <ShortcutsProvider>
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
                        {isSubscriptionExpired &&
                          !pathname.startsWith('/settings/subscription') && (
                            <SubscriptionExpiredBanner />
                          )}
                        {children}
                      </div>
                    </SidebarInset>
                    <SearchCommand />
                    {isOwnerOrAdmin && <NotificationInitializer />}
                    <OnlineTracker />
                    {/* A workshop with no time zone gets the browser's, once. */}
                    {organizationId && !data.timezone && <TimezoneBackfill />}
                    <InstallBanner />
                  </ShortcutsProvider>
                </FeatureHintProvider>
              </ConfirmProvider>
            </CurrencySettingsProvider>
          </DateSettingsProvider>
        </SidebarProvider>
        <MobileBottomNav isSuperAdmin={data.isSuperAdmin} tireHotelEnabled={tireHotelEnabled} />
        {supportEnabled && <SupportBubble />}
      </ServiceTypeProvider>
    </NextIntlClientProvider>
  )
}
