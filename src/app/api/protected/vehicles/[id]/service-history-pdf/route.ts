import { NextResponse } from 'next/server'
import { renderToBuffer } from '@react-pdf/renderer'
import '@/features/vehicles/Components/invoice-pdf/fonts'
import { cookies } from 'next/headers'
import { getAuthContext } from '@/lib/get-auth-context'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { ServiceHistoryPDF } from '@/features/vehicles/Components/service-history-pdf/ServiceHistoryPDF'
import React from 'react'
import { getFeatures } from '@/lib/features'
import { getWrmsLogoDataUri } from '@/lib/wrms-branding'
import { apiError } from '@/lib/api-error'
import { loadLogoDataUri } from '@/lib/logo-data-uri'
import { serialiseDecimals } from '@/lib/serialise-decimals'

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
      ...pdfMessages.invoice,
      ...pdfMessages.common,
      ...(pdfMessages.serviceHistory || {}),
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
    const [vehicle, settings] = await withTenant(ctx.organizationId, async (tx) => {
      const vehicle = await tx.vehicle.findFirst({
        where: { id, organizationId: ctx.organizationId },
        select: {
          id: true,
          make: true,
          model: true,
          year: true,
          vin: true,
          licensePlate: true,
          mileage: true,
          customer: {
            select: {
              name: true,
              email: true,
              phone: true,
              company: true,
            },
          },
        },
      })
      const settings = await tx.appSetting.findMany({
        where: { organizationId: ctx.organizationId },
      })
      return [vehicle, settings] as const
    })
    const org = await orgPromise

    if (!vehicle) {
      return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })
    }

    // Fetch all service records for this vehicle, ordered by date descending
    // The organisation is on the filter as well as declared. It was scoped by
    // the vehicle id alone, relying on the read above having established that
    // the vehicle belongs to this workshop -- true, but inherited from an
    // earlier query rather than stated by this one.
    const records = await withTenant(ctx.organizationId, (tx) =>
      tx.serviceRecord.findMany({
      where: { vehicleId: id, organizationId: ctx.organizationId },
      orderBy: { serviceDate: 'desc' },
      select: {
        id: true,
        title: true,
        type: true,
        status: true,
        serviceDate: true,
        mileage: true,
        techName: true,
        invoiceNumber: true,
        cost: true,
        totalAmount: true,
        partItems: {
          select: { name: true, quantity: true, unit: true, unitPrice: true, total: true },
        },
        laborItems: {
          select: { description: true, hours: true, rate: true, total: true },
        },
      },
    }))

    // Build settings map
    const settingsMap: Record<string, string> = {}
    for (const s of settings) settingsMap[s.key] = s.value

    // Override labels for marine service type
    const serviceType = settingsMap['workshop.serviceType'] || 'automotive'
    if (serviceType === 'marine') {
      if (pdfMessages.invoice.mileageMarine) labels.mileage = pdfMessages.invoice.mileageMarine
      if (pdfMessages.invoice.vinMarine) labels.vin = pdfMessages.invoice.vinMarine
      if (pdfMessages.invoice.plateMarine) labels.plate = pdfMessages.invoice.plateMarine
      if (pdfMessages.invoice.vehicleMarine) labels.vehicle = pdfMessages.invoice.vehicleMarine
      labels.km = 'hrs'
      labels.mi = 'hrs'
      labels.mileageCol = labels.mileageColMarine || 'Engine Hrs'
    }

    // Load company logo as base64 data URI
    const logoDataUri = await loadLogoDataUri(settingsMap['workshop.logo'])

    const invoiceSettings = {
      currencyCode: settingsMap['workshop.currencyCode'] || 'USD',
      currencyFormat: (settingsMap['workshop.currencyFormat'] === 'code' ? 'code' : 'symbol') as
        | 'symbol'
        | 'code',
      unitSystem: settingsMap['workshop.unitSystem'] || 'imperial',
      dateFormat: settingsMap['workshop.dateFormat'] || undefined,
      timezone: settingsMap['workshop.timezone'] || undefined,
    }

    const templateConfig = {
      primaryColor:
        settingsMap['invoice.primaryColor'] ||
        settingsMap['invoice.template.primaryColor'] ||
        '#d97706',
      fontFamily:
        settingsMap['invoice.fontFamily'] ||
        settingsMap['invoice.template.fontFamily'] ||
        'Helvetica',
      showLogo:
        (settingsMap['invoice.showLogo'] ?? settingsMap['invoice.template.showLogo']) !== 'false',
      showCompanyName: settingsMap['invoice.showCompanyName'] !== 'false',
      logoSize: Number(settingsMap['invoice.logoSize']) || 100,
    }

    // Check if WRMS Pro branding should be shown
    const features = await getFeatures(ctx.organizationId)
    let wrmsLogoDataUri: string | undefined
    if (!features.brandingRemoved) {
      wrmsLogoDataUri = await getWrmsLogoDataUri()
    }

    const element = React.createElement(ServiceHistoryPDF, {
      vehicle,
      records: serialiseDecimals(records),
      workshop: {
        name: org?.name || '',
        address: settingsMap['workshop.address'] || '',
        phone: settingsMap['workshop.phone'] || '',
        email: settingsMap['workshop.email'] || '',
      },
      invoiceSettings,
      logoDataUri,
      template: templateConfig,
      wrmsLogoDataUri,
      labels,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }) as any
    const pdfBuffer = await renderToBuffer(element)

    const vehicleName = `${vehicle.year} ${vehicle.make} ${vehicle.model}`
    const fileName = `Service-History-${vehicleName.replace(/\s+/g, '-')}`

    const finalBuffer = pdfBuffer.buffer.slice(
      pdfBuffer.byteOffset,
      pdfBuffer.byteOffset + pdfBuffer.byteLength
    ) as ArrayBuffer

    return new NextResponse(finalBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${fileName}.pdf"`,
      },
    })
  } catch (error) {
    return apiError(error, {
      fallback: 'Failed to generate PDF',
      context: { route: 'vehicles/service-history-pdf' },
    })
  }
}
