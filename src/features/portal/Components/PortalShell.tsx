import { redirect } from 'next/navigation'
import { withTenant } from '@/lib/tenant-db'
import { getCustomerSession } from '@/lib/customer-session'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { getTranslations } from 'next-intl/server'
import { PortalFooter } from './PortalFooter'
import { PortalHeader } from './PortalHeader'
import { loadPortalLook } from '@/features/portal/Lib/portalLook.server'
import { portalThemeProps } from '@/features/portal/Lib/theme'

export async function PortalShell({
  orgId: orgParam,
  children,
}: {
  orgId: string
  children: React.ReactNode
}) {
  const t = await getTranslations('portal.shell')

  // Resolve slug or id to real org
  const org = await resolvePortalOrg(orgParam)

  if (!org) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold">{t('notFound')}</h1>
          <p className="mt-2 text-muted-foreground">{t('portalNotExist')}</p>
        </div>
      </div>
    )
  }

  const orgId = org.id

  // Check portal is enabled.
  //
  // Each read declares the tenant where it stands rather than the component
  // being enclosed: two of the three are followed by a `redirect()`, which
  // works by throwing, and a transaction is not a thing to unwind a redirect
  // through.
  const portalSetting = await withTenant(orgId, (tx) =>
    tx.appSetting.findUnique({
      where: {
        organizationId_key: {
          organizationId: orgId,
          key: SETTING_KEYS.PORTAL_ENABLED,
        },
      },
    })
  )

  if (portalSetting?.value !== 'true') {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold">{t('portalNotAvailable')}</h1>
          <p className="mt-2 text-muted-foreground">{t('portalNotEnabled')}</p>
        </div>
      </div>
    )
  }

  // Check customer session
  const session = await getCustomerSession()

  if (!session || session.organizationId !== orgId) {
    redirect(`/portal/${orgParam}/auth/login`)
  }

  // Get customer info. Scoped: the session's organisation was matched against
  // the one in the URL above, but the customer lookup itself was by id alone.
  const customer = await withTenant(orgId, (tx) =>
    tx.customer.findFirst({
      where: { id: session.customerId, organizationId: orgId },
      select: { name: true },
    })
  )

  if (!customer) {
    redirect(`/portal/${orgParam}/auth/login`)
  }

  // Get org branding, contact details, and theme look in parallel
  const [brandingRows, look] = await Promise.all([
    withTenant(orgId, (tx) =>
      tx.appSetting.findMany({
        where: {
          organizationId: orgId,
          key: {
            in: [
              SETTING_KEYS.COMPANY_LOGO,
              SETTING_KEYS.WORKSHOP_ADDRESS,
              SETTING_KEYS.WORKSHOP_PHONE,
              SETTING_KEYS.WORKSHOP_EMAIL,
            ],
          },
        },
        select: { key: true, value: true },
      })
    ),
    loadPortalLook(orgId),
  ])
  const branding = (key: string) => brandingRows.find((row) => row.key === key)?.value || null

  return (
    <div
      {...portalThemeProps(look)}
      className="portal-themed flex min-h-svh flex-col bg-background text-foreground"
    >
      {/* Same top hairline as the app: primary fading out to the right. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-px bg-linear-to-r from-brand via-brand/35 to-transparent"
      />
      <PortalHeader
        orgId={orgParam}
        orgName={org.name}
        orgLogo={branding(SETTING_KEYS.COMPANY_LOGO) ? `/api/public/logo/${orgParam}` : undefined}
        customerName={customer.name}
      />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>

      <PortalFooter
        address={branding(SETTING_KEYS.WORKSHOP_ADDRESS)}
        phone={branding(SETTING_KEYS.WORKSHOP_PHONE)}
        email={branding(SETTING_KEYS.WORKSHOP_EMAIL)}
        className="bg-muted/10"
      />
    </div>
  )
}
