import { NextResponse } from 'next/server'
import { renderToBuffer } from '@react-pdf/renderer'
import '@/features/vehicles/Components/invoice-pdf/fonts'
import { headers } from 'next/headers'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { InspectionPDF } from '@/features/inspections/Components/InspectionPDF'
import React from 'react'
import { loadInspectionPhotos } from '@/features/inspections/Lib/inspectionPhotos'
import { getFeatures } from '@/lib/features'
import { getWrmsLogoDataUri } from '@/lib/wrms-branding'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { resolveCustomerLocale } from '@/i18n/locale-from-request'
import { apiError } from '@/lib/api-error'
import { requestLogger } from '@/lib/request-context'
import { loadLogoDataUri } from '@/lib/logo-data-uri'
import { rateLimit } from '@/lib/rate-limit'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgId: string; token: string }> }
) {
  // Same limit as the invoice share PDF beside it: rendering is synchronous and
  // in the request path, so an unlimited caller is a CPU and memory cost.
  const limited = await rateLimit(request, { limit: 20, windowMs: 60_000 })
  if (limited) return limited

  try {
    const { orgId: orgParam, token } = await params

    // Resolve slug (e.g. "egelandauto") or UUID to the real org ID
    const resolvedOrg = await resolvePortalOrg(orgParam)
    const orgId = resolvedOrg?.id ?? orgParam

    // Load locale-based PDF translations
    const headerStore = await headers()
    const locale = await resolveCustomerLocale(orgId, headerStore.get('accept-language'))
    let pdfMessages: Record<string, Record<string, string>>
    try {
      pdfMessages = (await import(`../../../../../../../../../messages/${locale}/pdf.json`)).default
    } catch {
      pdfMessages = (await import(`../../../../../../../../../messages/en/pdf.json`)).default
    }
    const labels = {
      ...pdfMessages.inspection,
      ...pdfMessages.common,
    }

    // Each read declares the tenant where it stands: the route returns early
    // on a missing inspection and ends by laying out a PDF.
    const inspection = await withTenant(orgId, (tx) =>
      tx.inspection.findFirst({
        where: { publicToken: token, organizationId: orgId },
        include: {
          vehicle: {
            select: {
              make: true,
              model: true,
              year: true,
              vin: true,
              licensePlate: true,
              mileage: true,
              // Data minimisation (GDPR Art. 5(1)(c)): this certificate is
              // generated from a public link, so it carries only the name needed
              // to identify whose vehicle was tested.
              customer: { select: { name: true } },
            },
          },
          template: { select: { name: true, severityScale: true, country: true } },
          items: { orderBy: { sortOrder: 'asc' } },
        },
      })
    )

    if (!inspection) {
      return NextResponse.json({ error: 'Inspection not found' }, { status: 404 })
    }

    // `organizations` is the tenant root -- no organizationId of its own, no
    // policy -- so it stays on the module client and the two still overlap.
    const [settings, org] = await Promise.all([
      withTenant(orgId, (tx) => tx.appSetting.findMany({ where: { organizationId: orgId } })),
      db.organization.findUnique({
        where: { id: orgId },
        select: { name: true, portalSlug: true },
      }),
    ])

    const settingsMap: Record<string, string> = {}
    for (const s of settings) settingsMap[s.key] = s.value

    // Override labels for marine service type
    const serviceType = settingsMap['workshop.serviceType'] || 'automotive'
    if (serviceType === 'marine') {
      if (pdfMessages.inspection.mileageMarine)
        labels.mileage = pdfMessages.inspection.mileageMarine
      if (pdfMessages.inspection.vinMarine) labels.vin = pdfMessages.inspection.vinMarine
      if (pdfMessages.inspection.plateMarine) labels.plate = pdfMessages.inspection.plateMarine
      if (pdfMessages.inspection.vehicleMarine)
        labels.vehicle = pdfMessages.inspection.vehicleMarine
      if (pdfMessages.inspection.titleMarine) labels.title = pdfMessages.inspection.titleMarine
      if (pdfMessages.inspection.footerTextMarine)
        labels.footerText = pdfMessages.inspection.footerTextMarine
    }

    const logoDataUri = await loadLogoDataUri(settingsMap['workshop.logo'])

    const features = await getFeatures(orgId)
    let wrmsLogoDataUri: string | undefined
    if (!features.brandingRemoved) {
      wrmsLogoDataUri = await getWrmsLogoDataUri()
    }

    const template = {
      primaryColor: settingsMap['invoice.primaryColor'] || '#d97706',
      fontFamily: settingsMap['invoice.fontFamily'] || 'Helvetica',
      showLogo: settingsMap['invoice.showLogo'] !== 'false',
      showCompanyName: settingsMap['invoice.showCompanyName'] !== 'false',
      headerStyle: settingsMap['invoice.headerStyle'] || 'standard',
    }

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
    const portalSlug = org?.portalSlug
    const portalEnabled = settingsMap['portal.enabled'] === 'true'
    const portalUrl = portalEnabled ? `${appUrl}/portal/${portalSlug || orgId}` : undefined

    // Photos are an enhancement; the certificate is the document. See the
    // protected route for why this is not allowed to fail the download.
    let photos: Awaited<ReturnType<typeof loadInspectionPhotos>>['photos'] = {}
    let photosOmitted = 0
    try {
      ;({ photos, omitted: photosOmitted } = await loadInspectionPhotos(orgId, inspection.items))
    } catch (error) {
      ;(await requestLogger({ route: 'share/inspection/pdf' })).warn(
        'Photo embedding failed; rendering the PDF without photos',
        { err: error }
      )
    }

    const element = React.createElement(InspectionPDF, {
      data: inspection,
      workshop: {
        name: org?.name || '',
        address: settingsMap['workshop.address'] || '',
        phone: settingsMap['workshop.phone'] || '',
        email: settingsMap['workshop.email'] || '',
      },
      logoDataUri,
      wrmsLogoDataUri,
      dateFormat: settingsMap['workshop.dateFormat'] || undefined,
      timezone: settingsMap['workshop.timezone'] || undefined,
      template,
      portalUrl,
      labels,
      photos,
      photosOmitted,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }) as any
    const buffer = await renderToBuffer(element)

    const vehicleName = `${inspection.vehicle.year}-${inspection.vehicle.make}-${inspection.vehicle.model}`
    const fileName = `Inspection-${vehicleName}.pdf`

    return new NextResponse(
      buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer,
      {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${fileName}"`,
        },
      }
    )
  } catch (error) {
    return apiError(error, {
      fallback: 'Failed to generate PDF',
      context: { route: 'share/inspection/pdf' },
    })
  }
}
