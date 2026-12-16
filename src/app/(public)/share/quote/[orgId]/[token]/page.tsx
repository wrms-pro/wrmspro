import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { notFound } from 'next/navigation'
import { QuoteView } from './quote-view'
import { getFeatures } from '@/lib/features'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { mergeWithDefaults } from '@/features/settings/Schema/invoiceLayoutSchema'
import { readLayoutConfig } from '@/features/settings/Lib/readLayoutConfig'
import type { Metadata } from 'next'
import { serialiseDecimals } from '@/lib/serialise-decimals'
import { taxLineName } from '@/lib/tax-components'
import { lookUpShareLink } from '@/lib/share-link.server'
import { ShareLinkExpiredCard } from '@/features/share-links/Components/ShareLinkExpiredCard'

export const revalidate = 60

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

export default async function PublicQuotePage({
  params,
}: {
  params: Promise<{ orgId: string; token: string }>
}) {
  const { orgId: orgParam, token } = await params

  // Resolve slug (e.g. "egelandauto") or UUID to the real org ID
  const resolvedOrg = await resolvePortalOrg(orgParam)
  const orgId = resolvedOrg?.id ?? orgParam

  const shareLookup = await lookUpShareLink('quote', orgParam, token)
  if (shareLookup.status === 'unknownWorkshop' || shareLookup.status === 'gone') {
    notFound()
  }
  if (shareLookup.status === 'expired') {
    return <ShareLinkExpiredCard kind="quote" />
  }

  const quote = await withTenant(orgId, (tx) =>
    tx.quote.findFirst({
      where: { publicToken: token, organizationId: orgId },
      include: {
        // Explicit select: internal unitCost/markupPercent must never reach
        // the public customer-facing payload
        partItems: {
          select: {
            id: true,
            partNumber: true,
            name: true,
            quantity: true,
            unit: true,
            unitPrice: true,
            total: true,
            excluded: true,
          },
        },
        laborItems: true,
        attachments: true,
        customer: {
          select: {
            name: true,
            email: true,
            phone: true,
            address: true,
            company: true,
            taxId: true,
          },
        },
        vehicle: {
          select: {
            make: true,
            model: true,
            year: true,
            vin: true,
            licensePlate: true,
          },
        },
      },
    })
  )

  if (!quote) {
    notFound()
  }

  // `organizations` is the tenant root and `getFeatures` opens its own
  // transaction, so all three still run concurrently.
  const [settings, org, features] = await Promise.all([
    withTenant(orgId, (tx) =>
      tx.appSetting.findMany({
        where: {
          organizationId: orgId,
          key: {
            in: [
              'workshop.address',
              'workshop.phone',
              'workshop.email',
              'workshop.logo',
              'workshop.currencyCode',
              'workshop.currencyFormat',
              'workshop.dateFormat',
              'workshop.timezone',
              'quote.primaryColor',
              'quote.headerStyle',
              'quote.logoSize',
              'invoice.primaryColor',
              'invoice.headerStyle',
              'portal.enabled',
              'quote.layoutConfig',
              'workshop.serviceType',
              'workshop.taxLabel',
              'workshop.taxComponents',
              'workshop.orgNumberLabel',
              'invoice.orgNumberLabel',
              'invoice.orgNumber',
              'invoice.bankAccount',
              'invoice.paymentTerms',
              'invoice.showBankAccount',
              'invoice.showOrgNumber',
            ],
          },
        },
      })
    ),
    db.organization.findUnique({
      where: { id: orgId },
      select: { name: true, portalSlug: true },
    }),
    getFeatures(orgId),
  ])

  // Fetch custom field values for this quote
  const customFieldValues = await withTenant(orgId, (tx) =>
    tx.customFieldValue.findMany({
      where: { entityId: quote.id, entityType: 'quote' },
      include: {
        field: {
          select: { id: true, label: true, fieldType: true, isActive: true, sortOrder: true },
        },
      },
      orderBy: { field: { sortOrder: 'asc' } },
    })
  )

  const customFields = customFieldValues
    .filter((v) => v.field.isActive && v.value)
    .map((v) => ({
      label: v.field.label,
      value: v.value,
      fieldType: v.field.fieldType,
      fieldId: v.field.id,
    }))

  const settingsMap: Record<string, string> = {}
  for (const s of settings) settingsMap[s.key] = s.value

  const workshop = {
    name: org?.name || '',
    address: settingsMap['workshop.address'] || '',
    phone: settingsMap['workshop.phone'] || '',
    email: settingsMap['workshop.email'] || '',
  }

  const currencyCode = settingsMap['workshop.currencyCode'] || 'AUD'
  const currencyFormat: 'symbol' | 'code' =
    settingsMap['workshop.currencyFormat'] === 'code' ? 'code' : 'symbol'

  // Rewrite logo URL for public access
  const rawLogoUrl = settingsMap['workshop.logo'] || ''
  let logoUrl = ''
  if (rawLogoUrl) {
    const match = rawLogoUrl.match(/^\/api\/files\/[^/]+\/(.+)$/)
    if (match) logoUrl = `/api/public/files/${orgId}/${token}/${match[1]}`
    else logoUrl = rawLogoUrl
  }

  // Rewrite attachment URLs for public access
  const imageAttachments = (quote.attachments || [])
    .filter((a) => a.category === 'image')
    .map((a) => ({
      ...a,
      fileUrl: a.fileUrl.replace(
        /^\/api\/protected\/files\/[^/]+\//,
        `/api/public/files/${orgId}/${token}/`
      ),
    }))
  const documentAttachments = (quote.attachments || [])
    .filter((a) => a.category === 'document')
    .map((a) => ({
      ...a,
      fileUrl: a.fileUrl.replace(
        /^\/api\/protected\/files\/[^/]+\//,
        `/api/public/files/${orgId}/${token}/`
      ),
    }))

  // Parse layout config
  const layoutConfig = mergeWithDefaults(
    readLayoutConfig(settingsMap['quote.layoutConfig'], 'quote.layoutConfig')
  )

  const primaryColor =
    settingsMap['quote.primaryColor'] || settingsMap['invoice.primaryColor'] || '#d97706'
  const headerStyle =
    settingsMap['quote.headerStyle'] || settingsMap['invoice.headerStyle'] || 'standard'

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
  const portalSlug = org?.portalSlug
  const portalEnabled = settingsMap['portal.enabled'] === 'true'
  const portalUrl = portalEnabled ? `${appUrl}/portal/${portalSlug || orgId}` : undefined

  const supplier = {
    companyName: org?.name || 'WRMS Pro',
    orgNumber: settingsMap['invoice.orgNumber'] || '',
    orgNumberLabel:
      settingsMap['workshop.orgNumberLabel'] || settingsMap['invoice.orgNumberLabel'] || 'ABN',
    address: settingsMap['workshop.address'] || '',
    phone: settingsMap['workshop.phone'] || '',
    email: settingsMap['workshop.email'] || '',
    bankAccount: settingsMap['invoice.bankAccount'] || '',
    paymentTerms: settingsMap['invoice.paymentTerms'] || '',
    showBankAccount: settingsMap['invoice.showBankAccount'] === 'true',
    showOrgNumber: settingsMap['invoice.showOrgNumber'] !== 'false',
  }

  return (
    <QuoteView
      quote={serialiseDecimals(quote)}
      workshop={workshop}
      supplier={supplier}
      currencyCode={currencyCode}
      currencyFormat={currencyFormat}
      orgId={orgId}
      token={token}
      logoUrl={logoUrl}
      showWrmsProBranding={!features.brandingRemoved}
      dateFormat={settingsMap['workshop.dateFormat'] || undefined}
      timezone={settingsMap['workshop.timezone'] || undefined}
      primaryColor={primaryColor}
      headerStyle={headerStyle}
      logoSize={Number(settingsMap['quote.logoSize']) || 100}
      portalUrl={portalUrl}
      imageAttachments={imageAttachments}
      documentAttachments={documentAttachments}
      layoutConfig={layoutConfig}
      customFields={customFields}
      taxLabel={taxLineName(
        {
          taxLabel: settingsMap['workshop.taxLabel'],
          taxComponents: settingsMap['workshop.taxComponents'],
        },
        String(quote.taxRate)
      )}
    />
  )
}
