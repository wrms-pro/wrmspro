import { db } from '@/lib/db'
import { normalizeWebsiteUrl } from '@/lib/normalize-url'
import { withTenant } from '@/lib/tenant-db'
import { notFound } from 'next/navigation'
import { InvoiceView } from './invoice-view'
import { getFeatures } from '@/lib/features'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { mergeWithDefaults } from '@/features/settings/Schema/invoiceLayoutSchema'
import { readLayoutConfig } from '@/features/settings/Lib/readLayoutConfig'
import type { Metadata } from 'next'
import { readInvoiceSettings } from '@/features/invoices/Lib/invoiceSettings'
import { serialiseDecimals } from '@/lib/serialise-decimals'
import { taxLineName } from '@/lib/tax-components'
import { lookUpShareLink } from '@/lib/share-link.server'
import { ShareLinkExpiredCard } from '@/features/share-links/Components/ShareLinkExpiredCard'

/** Rewrites /api/protected/files/[orgId]/[category]/[filename] to /api/public/files/[orgId]/[token]/[category]/[filename] */
function toPublicFileUrl(fileUrl: string, orgId: string, token: string): string {
  const match = fileUrl.match(/^\/api\/protected\/files\/[^/]+\/(.+)$/)
  if (match) return `/api/public/files/${orgId}/${token}/${match[1]}`
  // Legacy URLs pass through as-is
  return fileUrl
}

export const revalidate = 60

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

export default async function PublicInvoicePage({
  params,
}: {
  params: Promise<{ orgId: string; token: string }>
}) {
  const { orgId: orgParam, token } = await params

  // Resolve slug (e.g. "egelandauto") or UUID to the real org ID
  const resolvedOrg = await resolvePortalOrg(orgParam)
  const orgId = resolvedOrg?.id ?? orgParam

  // Enforce expiry rules (workshop-wide + per-document overrides + portal owner bypass)
  const shareLookup = await lookUpShareLink('invoice', orgParam, token)
  if (shareLookup.status === 'unknownWorkshop' || shareLookup.status === 'gone') {
    notFound()
  }
  if (shareLookup.status === 'expired') {
    return <ShareLinkExpiredCard kind="invoice" />
  }

  // Scoped to the organisation the URL names rather than found by token and
  // compared afterwards: a token belonging to another workshop is simply not
  // found.
  const invoice = await withTenant(orgId, (tx) =>
    tx.invoice.findFirst({
      where: {
        organizationId: orgId,
        OR: [{ publicToken: token }, { serviceRecord: { publicToken: token } }],
      },
      include: {
        serviceRecord: {
          include: {
            partItems: {
              select: {
                id: true,
                partNumber: true,
                name: true,
                quantity: true,
                unit: true,
                unitPrice: true,
                total: true,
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
                mileage: true,
                userId: true,
                organizationId: true,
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
              },
            },
          },
        },
        payments: { orderBy: { date: 'desc' } },
      },
    })
  )

  if (!invoice) {
    notFound()
  }

  // Merge the invoice billing fields and its related service record
  const record = { ...invoice.serviceRecord, ...invoice, id: invoice.serviceRecord.id }

  // Fetch workshop settings and features
  // `organizations` is the tenant root and `getFeatures` opens its own
  // transaction, so all three still run concurrently.
  const [settings, org, features] = await Promise.all([
    withTenant(orgId, (tx) =>
      tx.appSetting.findMany({
        where: {
          organizationId: record.organizationId,
          key: {
            in: [
              'workshop.unitSystem',
              'workshop.address',
              'workshop.phone',
              'workshop.email',
              'workshop.logo',
              'workshop.currencyCode',
              'workshop.currencyFormat',
              'invoice.bankAccount',
              'invoice.orgNumber',
              'invoice.paymentTerms',
              'invoice.footerNote',
              'invoice.showBankAccount',
              'invoice.showOrgNumber',
              'invoice.dueDays',
              'invoice.showLogo',
              'invoice.showCompanyName',
              'invoice.primaryColor',
              'invoice.headerStyle',
              'invoice.logoSize',
              'payment.providersEnabled',
              'payment.termsOfSale',
              'payment.termsOfSaleUrl',
              'workshop.dateFormat',
              'workshop.timezone',
              'workshop.serviceType',
              'workshop.taxLabel',
              'workshop.taxComponents',
              'portal.enabled',
              'invoice.layoutConfig',
              'telegram.botUsername',
            ],
          },
        },
      })
    ),
    record.organizationId
      ? db.organization.findUnique({
          where: { id: record.organizationId },
          select: { name: true, portalSlug: true },
        })
      : null,
    getFeatures(orgId),
  ])

  // Fetch findings for this service record (open ones to show on invoice)
  // Findings and custom fields in one transaction. Sequential rather than
  // Promise.all: one connection runs one statement at a time.
  const [findings, customFieldValues] = await withTenant(orgId, async (tx) => {
    const findings = await tx.vehicleFinding.findMany({
      where: { serviceRecordId: record.id, status: { not: 'resolved' } },
      select: { description: true, severity: true, notes: true },
      orderBy: { createdAt: 'desc' },
    })

    const customFieldValues = await tx.customFieldValue.findMany({
      where: { entityId: record.id, entityType: 'service_record' },
      include: {
        field: {
          select: { id: true, label: true, fieldType: true, isActive: true, sortOrder: true },
        },
      },
      orderBy: { field: { sortOrder: 'asc' } },
    })

    return [findings, customFieldValues] as const
  })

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

  const invoiceSettings = readInvoiceSettings(settingsMap)

  const showLogo = settingsMap['invoice.showLogo'] !== 'false'
  const showCompanyName = settingsMap['invoice.showCompanyName'] !== 'false'
  const rawLogoUrl = settingsMap['workshop.logo'] || ''
  const logoUrl = rawLogoUrl ? toPublicFileUrl(rawLogoUrl, orgId, token) : ''

  // Determine which online payment providers are enabled for this org
  const enabledProvidersRaw = settingsMap['payment.providersEnabled'] || ''
  const enabledProviders = enabledProvidersRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  // Rewrite attachment file URLs to use the public file route (no auth required)
  // Only include attachments marked for invoice display
  const publicRecord = {
    ...record,
    attachments: record.attachments
      .filter((att) => att.includeInInvoice !== false)
      .map((att) => ({
        ...att,
        fileUrl: toPublicFileUrl(att.fileUrl, orgId, token),
      })),
  }

  // Parse layout config
  const layoutConfig = mergeWithDefaults(
    readLayoutConfig(settingsMap['invoice.layoutConfig'], 'invoice.layoutConfig')
  )

  // The stored URL is a free-text setting rendered as a link on a public page,
  // so only an http(s) website gets through; anything else falls back to the
  // hosted terms (or nothing) rather than being linked.
  const termsOfSaleUrl =
    normalizeWebsiteUrl(settingsMap['payment.termsOfSaleUrl'] ?? '') ||
    (settingsMap['payment.termsOfSale'] ? `/share/terms/${orgId}` : undefined)

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
  const portalSlug = org?.portalSlug
  const portalEnabled = settingsMap['portal.enabled'] === 'true'
  const portalUrl = portalEnabled ? `${appUrl}/portal/${portalSlug || orgId}` : undefined

  const telegramBotUsername = settingsMap['telegram.botUsername'] || ''
  const telegramBotLink = telegramBotUsername ? `https://t.me/${telegramBotUsername}` : undefined

  return (
    <InvoiceView
      record={serialiseDecimals(publicRecord)}
      workshop={workshop}
      currencyCode={currencyCode}
      currencyFormat={currencyFormat}
      orgId={orgId}
      token={token}
      enabledProviders={enabledProviders}
      invoiceSettings={invoiceSettings}
      logoUrl={logoUrl}
      showLogo={showLogo}
      showCompanyName={showCompanyName}
      showWrmsProBranding={!features.brandingRemoved}
      dateFormat={settingsMap['workshop.dateFormat'] || undefined}
      timezone={settingsMap['workshop.timezone'] || undefined}
      termsOfSaleUrl={termsOfSaleUrl}
      primaryColor={settingsMap['invoice.primaryColor'] || '#d97706'}
      headerStyle={settingsMap['invoice.headerStyle'] || 'standard'}
      logoSize={Number(settingsMap['invoice.logoSize']) || 100}
      portalUrl={portalUrl}
      layoutConfig={layoutConfig}
      customFields={customFields}
      findings={findings}
      telegramBotLink={telegramBotLink}
      taxLabel={taxLineName(
        {
          taxLabel: settingsMap['workshop.taxLabel'],
          taxComponents: settingsMap['workshop.taxComponents'],
        },
        String(record.taxRate)
      )}
    />
  )
}
