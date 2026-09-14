import { NextResponse } from 'next/server'
import { renderToBuffer } from '@react-pdf/renderer'
import '@/features/vehicles/Components/invoice-pdf/fonts'
import { cookies } from 'next/headers'
import { getAuthContext } from '@/lib/get-auth-context'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { InspectionPDF } from '@/features/inspections/Components/InspectionPDF'
import React from 'react'
import { loadInspectionPhotos } from '@/features/inspections/Lib/inspectionPhotos'
import { getFeatures } from '@/lib/features'
import { getWrmsLogoDataUri } from '@/lib/wrms-branding'
import { apiError } from '@/lib/api-error'
import { requestLogger } from '@/lib/request-context'
import { loadLogoDataUri } from '@/lib/logo-data-uri'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await getAuthContext()
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Load locale-based PDF translations
    const cookieStore = await cookies()
    const locale = cookieStore.get('locale')?.value || 'en'
    let pdfMessages: Record<string, Record<string, string>>
    try {
      pdfMessages = (await import(`../../../../../../../messages/${locale}/pdf.json`)).default
    } catch {
      pdfMessages = (await import(`../../../../../../../messages/en/pdf.json`)).default
    }
    const labels = {
      ...pdfMessages.inspection,
      ...pdfMessages.common,
    }

    const { id } = await params

    // The organisation is the tenant root -- no organizationId, no policy --
    // so it stays on the module client and keeps its head start.
    const orgPromise = db.organization.findUnique({
      where: { id: ctx.organizationId },
      select: { name: true },
    })

    // Sequential inside the transaction, not Promise.all: a transaction is
    // one connection running one statement at a time, so the parallelism was
    // already notional once these two shared it.
    const [inspection, settings] = await withTenant(ctx.organizationId, async (tx) => {
      const inspection = await tx.inspection.findFirst({
        where: { id, organizationId: ctx.organizationId },
        include: {
          vehicle: {
            select: {
              make: true,
              model: true,
              year: true,
              vin: true,
              licensePlate: true,
              mileage: true,
              customer: { select: { name: true, email: true, phone: true } },
            },
          },
          template: { select: { name: true, severityScale: true, country: true } },
          items: { orderBy: { sortOrder: 'asc' } },
        },
      })
      const settings = await tx.appSetting.findMany({
        where: { organizationId: ctx.organizationId },
      })
      return [inspection, settings] as const
    })
    const org = await orgPromise

    if (!inspection) {
      return NextResponse.json({ error: 'Inspection not found' }, { status: 404 })
    }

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

    const features = await getFeatures(ctx.organizationId)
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

    // Photos are an enhancement; the certificate is the document. Anything that
    // goes wrong embedding them is logged and dropped rather than allowed to
    // fail a download of a report the workshop has already issued.
    let photos: Awaited<ReturnType<typeof loadInspectionPhotos>>['photos'] = {}
    let photosOmitted = 0
    try {
      ;({ photos, omitted: photosOmitted } = await loadInspectionPhotos(ctx.organizationId, inspection.items))
    } catch (error) {
      ;(await requestLogger({ route: 'inspections/pdf' })).warn(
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
      context: { route: 'inspections/pdf' },
    })
  }
}
