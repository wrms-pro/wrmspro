import { redirect } from 'next/navigation'
import { withTenant } from '@/lib/tenant-db'
import { getCustomerSession } from '@/lib/customer-session'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { getTranslations } from 'next-intl/server'
import { PortalHeader } from './PortalHeader'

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

  // Get org branding
  const logoSetting = await withTenant(orgId, (tx) =>
    tx.appSetting.findUnique({
      where: {
        organizationId_key: {
          organizationId: orgId,
          key: SETTING_KEYS.COMPANY_LOGO,
        },
      },
    })
  )

  return (
    <div className="flex min-h-svh flex-col bg-muted/20">
      {/* Same top hairline as the app: primary fading out to the right. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-px bg-linear-to-r from-brand via-brand/35 to-transparent"
      />
      <PortalHeader
        orgId={orgParam}
        orgName={org.name}
        orgLogo={logoSetting?.value ? `/api/public/logo/${orgParam}` : undefined}
        customerName={customer.name}
      />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      
      <footer className="mt-auto border-t border-border/40 bg-muted/10 py-6 text-center text-sm text-muted-foreground">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p>100 George Street, Sydney NSW 2000, Australia</p>
          <p className="mt-1">Mon-Fri from 8am to 5pm | 0434 930 437 | <a href="mailto:support@wrmspro.com" className="hover:text-foreground transition-colors">support@wrmspro.com</a></p>
        </div>
      </footer>
    </div>
  )
}
