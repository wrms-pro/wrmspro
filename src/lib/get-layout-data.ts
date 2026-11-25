import { cache } from 'react'
import { getCachedSession, getCachedMembership } from './cached-session'
import { getCachedUserFlags } from './cached-user'
import { db } from './db'
import { withTenant, withUserContext } from './tenant-db'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { getFeatures } from './features'
import { isTireHotelEnabled } from '@/features/tire-hotel/Lib/tireHotelSettings'

/**
 * Workshop settings the authenticated layout reads on every navigation, read
 * here in the same query as the ones above instead of in a second transaction
 * of its own after this one returned.
 */
export const LAYOUT_SETTING_KEYS = [
  SETTING_KEYS.FEATURE_HINTS_SEEN,
  SETTING_KEYS.FEATURE_HINTS_PENDING,
  'license.expiresAt',
  'license.valid',
  'license.expiryDismissed',
] as const

type AuthResult =
  | { status: 'unauthenticated' }
  | { status: 'no-organization' }
  | {
      status: 'ok'
      userId: string
      organizationId: string
      role: string
      isSuperAdmin: boolean
      emailVerified: boolean
      lastSeenVersion: string | null
      companyLogo: string | undefined
      dateFormat: string | undefined
      timeFormat: string | undefined
      timezone: string | undefined
      weekStartDay: number
      serviceType: string | undefined
      currencyCode: string | undefined
      currencyFormat: string | undefined
      organizations: { id: string; name: string; role: string }[]
      /** Raw values of LAYOUT_SETTING_KEYS that are set. */
      layoutSettings: Map<string, string>
    }

// Memoised for the request: the authenticated layout, the settings layout and
// eleven settings pages each call this, and every one of them used to repeat
// the three reads below -- six round trips a time.
export const getLayoutData = cache(async (): Promise<AuthResult> => {
  const session = await getCachedSession()
  if (!session?.user?.id) return { status: 'unauthenticated' }

  const [membership, user] = await Promise.all([
    getCachedMembership(session.user.id),
    getCachedUserFlags(session.user.id),
  ])

  // User record deleted (e.g. admin removed the account) but session cookie still cached
  if (!user) return { status: 'unauthenticated' }

  const isSuperAdmin = user.isSuperAdmin

  if (!membership && !isSuperAdmin) return { status: 'no-organization' }

  // Start the plan and tire-hotel lookups now: they need only the
  // organisation, and the layout awaits both straight after this returns.
  // Both are React cache()d, so the layout's own calls pick up these same
  // promises instead of starting a second, sequential wave of transactions.
  // The catch only stops an unobserved rejection; whoever awaits the cached
  // promise still sees the error.
  if (membership) {
    getFeatures(membership.organizationId).catch(() => {
      /* observed by the layout's own await */
    })
    isTireHotelEnabled(membership.organizationId).catch(() => {
      /* observed by the layout's own await */
    })
  }

  const [orgSettings, memberships] = await Promise.all([
    membership
      ? withTenant(membership.organizationId, (tx) =>
          tx.appSetting.findMany({
            where: {
              organizationId: membership.organizationId,
              key: {
                in: [
                  SETTING_KEYS.COMPANY_LOGO,
                  SETTING_KEYS.DATE_FORMAT,
                  SETTING_KEYS.TIME_FORMAT,
                  SETTING_KEYS.TIMEZONE,
                  SETTING_KEYS.WORKBOARD_WEEK_START_DAY,
                  SETTING_KEYS.SERVICE_TYPE,
                  SETTING_KEYS.CURRENCY_CODE,
                  SETTING_KEYS.CURRENCY_FORMAT,
                  ...LAYOUT_SETTING_KEYS,
                ],
              },
            },
            select: { key: true, value: true },
          })
        )
      : null,
    withUserContext(session.user.id, (tx) =>
      tx.organizationMember.findMany({
        where: { userId: session.user.id },
        select: {
          role: true,
          organization: { select: { id: true, name: true } },
        },
      })
    ),
  ])

  const orgMap = new Map(orgSettings?.map((s) => [s.key, s.value]) ?? [])

  return {
    status: 'ok',
    userId: session.user.id,
    organizationId: membership?.organizationId ?? '',
    role: isSuperAdmin ? 'super_admin' : (membership?.role ?? 'member'),
    isSuperAdmin,
    emailVerified: user?.emailVerified ?? false,
    lastSeenVersion: user?.lastSeenVersion ?? null,
    companyLogo: orgMap.get(SETTING_KEYS.COMPANY_LOGO) || undefined,
    dateFormat: orgMap.get(SETTING_KEYS.DATE_FORMAT) || undefined,
    timeFormat: orgMap.get(SETTING_KEYS.TIME_FORMAT) || undefined,
    timezone: orgMap.get(SETTING_KEYS.TIMEZONE) || undefined,
    weekStartDay: parseInt(orgMap.get(SETTING_KEYS.WORKBOARD_WEEK_START_DAY) || '1', 10),
    serviceType: orgMap.get(SETTING_KEYS.SERVICE_TYPE) || undefined,
    currencyCode: orgMap.get(SETTING_KEYS.CURRENCY_CODE) || undefined,
    currencyFormat: orgMap.get(SETTING_KEYS.CURRENCY_FORMAT) || undefined,
    organizations: memberships.map((m) => ({
      id: m.organization.id,
      name: m.organization.name,
      role: m.role,
    })),
    layoutSettings: new Map(
      [...orgMap].filter(([key]) => (LAYOUT_SETTING_KEYS as readonly string[]).includes(key))
    ),
  }
})
