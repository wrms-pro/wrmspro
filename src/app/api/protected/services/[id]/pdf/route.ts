import { NextResponse } from 'next/server'
import { renderToBuffer } from '@react-pdf/renderer'
import '@/features/vehicles/Components/invoice-pdf/fonts'
import { cookies } from 'next/headers'
import { getAuthContext } from '@/lib/get-auth-context'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { InvoicePDF } from '@/features/vehicles/Components/InvoicePDF'
import React from 'react'
import { PDFDocument } from 'pdf-lib'
import { getFeatures } from '@/lib/features'
import { getWrmsLogoDataUri } from '@/lib/wrms-branding'
import { formatDateForPdf } from '@/lib/format'
import { mergeWithDefaults } from '@/features/settings/Schema/invoiceLayoutSchema'
import { readLayoutConfig } from '@/features/settings/Lib/readLayoutConfig'
import { markInvoiceIssued } from '@/features/onboarding/Lib/markInvoiceIssued'
import { apiError } from '@/lib/api-error'
import { sumPayments, effectiveTotal } from '@/features/invoices/Lib/invoiceAmounts'
import { readInvoiceSettings } from '@/features/invoices/Lib/invoiceSettings'
import { loadLogoDataUri } from '@/lib/logo-data-uri'
import { readStoredFile } from '@/lib/storage'
import { type DecimalLike } from '@/lib/money-prisma'
import { serialiseDecimals } from '@/lib/serialise-decimals'
import { taxLineName } from '@/lib/tax-components'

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
    }

    const { id } = await params

    // The organisation is the tenant root -- no organizationId, no policy --
    // so it stays on the module client and keeps its head start.
    const orgPromise = db.organization.findUnique({
      where: { id: ctx.organizationId },
      select: { name: true, portalSlug: true },
    })

    // Sequential inside the transaction, not Promise.all: a transaction is
    // one connection running one statement at a time, so the parallelism was
    // already notional once these two shared it.
    const [record, settings] = await withTenant(ctx.organizationId, async (tx) => {
      const record = await tx.serviceRecord.findFirst({
        where: { id, organizationId: ctx.organizationId },
        include: {
          partItems: true,
          laborItems: true,
          attachments: true,
          payments: { orderBy: { date: 'desc' } },
          // Pull the linked technician's current name as the source of truth.
          // The denormalized `techName` field can drift out of sync; the FK
          // relation is always correct. The PDF prefers technician.name and
          // falls back to techName for legacy records that have no FK.
          technician: { select: { name: true } },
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
      })
      const settings = await tx.appSetting.findMany({
        where: { organizationId: ctx.organizationId },
      })
      return [record, settings] as const
    })
    const org = await orgPromise

    if (!record) {
      return NextResponse.json({ error: 'Record not found' }, { status: 404 })
    }

    // Getting-started checklist: a downloaded invoice leaves no other trace
    // in the data, so record it here. Best-effort, never blocks the PDF.
    void markInvoiceIssued(ctx.organizationId, ctx.userId, record.id)

    // Fetch findings for this service record (open ones to show on invoice)
    const findings = await withTenant(ctx.organizationId, (tx) =>
      tx.vehicleFinding.findMany({
        where: { serviceRecordId: record.id, status: { not: 'resolved' } },
        select: { description: true, severity: true, notes: true },
        orderBy: { createdAt: 'desc' },
      })
    )

    // Fetch custom field values for this service record
    const customFieldValues = await withTenant(ctx.organizationId, (tx) =>
      tx.customFieldValue.findMany({
        where: { entityId: record.id, entityType: 'service_record' },
        include: {
          field: { select: { label: true, fieldType: true, isActive: true, sortOrder: true } },
        },
        orderBy: { field: { sortOrder: 'asc' } },
      })
    )

    const customFields = customFieldValues
      .filter((v) => v.field.isActive && v.value)
      .map((v) => ({
        fieldId: v.fieldId,
        label: v.field.label,
        value: v.value,
        fieldType: v.field.fieldType,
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
      // Override unit labels for engine hours
      labels.km = 'hrs'
      labels.mi = 'hrs'
    }

    // Custom tax label override (e.g. "VAT", "MVA", "GST", "MwSt.")
    // The workshop's label, or the named tax components when this document's
    // rate is their combined rate (lib/tax-components).
    const customTaxLabel = taxLineName(
      {
        taxLabel: settingsMap['workshop.taxLabel'],
        taxComponents: settingsMap['workshop.taxComponents'],
      },
      String(record.taxRate)
    )
    if (customTaxLabel) {
      labels.tax = `${customTaxLabel} ({rate}%)`
    }
    // A document that charges tax is a tax invoice. Australian GST-registered
    // businesses must say so on it (ATO); a tax-free invoice keeps the plain title.
    if (Number(record.taxRate) > 0 && labels.taxTitle) {
      labels.title = labels.taxTitle
    }

    // Load image attachments as base64 data URIs for PDF embedding
    const imageAttachments: { fileName: string; dataUri: string; description?: string }[] = []
    const otherAttachments: { fileName: string; fileType: string }[] = []
    const pdfAttachments: { fileName: string; buffer: Buffer }[] = []

    // Only include attachments marked for invoice, then deduplicate by fileName
    const seenNames = new Set<string>()
    const uniqueAttachments = record.attachments
      .filter((att) => att.includeInInvoice !== false)
      .filter((att) => {
        if (seenNames.has(att.fileName)) return false
        seenNames.add(att.fileName)
        return true
      })

    for (const att of uniqueAttachments) {
      if (att.fileType.startsWith('image/')) {
        const buffer = await readStoredFile(att.fileUrl, { organizationId: ctx.organizationId }).catch(() => null)
        if (buffer) {
          imageAttachments.push({
            fileName: att.fileName,
            dataUri: `data:${att.fileType};base64,${buffer.toString('base64')}`,
            description: att.description || undefined,
          })
        } else {
          // A file that is gone is listed by name rather than sinking the PDF.
          otherAttachments.push({ fileName: att.fileName, fileType: att.fileType })
        }
      } else if (att.fileType === 'application/pdf') {
        const buffer = await readStoredFile(att.fileUrl, { organizationId: ctx.organizationId }).catch(() => null)
        if (buffer) {
          pdfAttachments.push({ fileName: att.fileName, buffer })
        } else {
          otherAttachments.push({ fileName: att.fileName, fileType: att.fileType })
        }
      } else {
        otherAttachments.push({ fileName: att.fileName, fileType: att.fileType })
      }
    }

    const logoDataUri = await loadLogoDataUri(settingsMap['workshop.logo'])

    const invoiceSettings = readInvoiceSettings(settingsMap)

    // Build payment summary
    const pdfDateFormat = settingsMap['workshop.dateFormat'] || undefined
    const pdfTimezone = settingsMap['workshop.timezone'] || undefined

    const paidFromPayments = sumPayments(record.payments ?? []).toNumber()
    const billedTotal = effectiveTotal(record).toNumber()
    const totalPaidForPdf = record.manuallyPaid ? billedTotal : paidFromPayments

    const paymentSummary =
      (record.payments && record.payments.length > 0) || record.manuallyPaid
        ? {
            totalPaid: totalPaidForPdf,
            payments: (record.payments || []).map(
              (p: { amount: DecimalLike | number; date: Date; method: string }) => ({
                amount: Number(p.amount),
                date: formatDateForPdf(p.date, pdfDateFormat, pdfTimezone),
                method: p.method,
              })
            ),
          }
        : undefined

    // Fetch layout config
    const layoutConfigSetting = await withTenant(ctx.organizationId, (tx) =>
      tx.appSetting.findUnique({
        where: {
          organizationId_key: { organizationId: ctx.organizationId, key: 'invoice.layoutConfig' },
        },
      })
    )
    const layoutConfig = mergeWithDefaults(
      readLayoutConfig(layoutConfigSetting?.value, 'invoice.layoutConfig')
    )

    const template = {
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
      headerStyle:
        settingsMap['invoice.headerStyle'] ||
        settingsMap['invoice.template.headerStyle'] ||
        'standard',
      logoSize: Number(settingsMap['invoice.logoSize']) || 100,
      layoutConfig,
    }

    // Check if WRMS Pro branding should be shown
    const features = await getFeatures(ctx.organizationId)
    let wrmsLogoDataUri: string | undefined
    if (!features.brandingRemoved) {
      wrmsLogoDataUri = await getWrmsLogoDataUri()
    }

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
    const portalSlug = org?.portalSlug
    const portalEnabled = settingsMap['portal.enabled'] === 'true'
    const portalUrl = portalEnabled
      ? `${appUrl}/portal/${portalSlug || ctx.organizationId}`
      : undefined

    // Generate Telegram QR if the telegram_qr section is visible in layout
    let telegramQrDataUri: string | undefined
    const telegramBotUsername = settingsMap['telegram.botUsername']
    const telegramQrVisible = layoutConfig.sections.some((s) => s.id === 'telegram_qr' && s.visible)
    if (telegramBotUsername && telegramQrVisible) {
      const { generateQrDataUri } = await import('@/lib/qr')
      telegramQrDataUri = await generateQrDataUri(`https://t.me/${telegramBotUsername}`, 200)
    }

    const element = React.createElement(InvoicePDF, {
      // The PDF renders these figures; a Decimal reaching a currency
      // formatter that expects a number prints as [object Object].
      data: serialiseDecimals({ ...record, customFields, findings }),
      workshop: {
        name: org?.name || '',
        address: settingsMap['workshop.address'] || '',
        phone: settingsMap['workshop.phone'] || '',
        email: settingsMap['workshop.email'] || '',
      },
      invoiceSettings,
      paymentSummary,
      imageAttachments,
      otherAttachments,
      pdfAttachmentNames: pdfAttachments.map((a) => a.fileName),
      logoDataUri,
      template,
      wrmsLogoDataUri,
      portalUrl,
      telegramQrDataUri,
      telegramLabel: labels?.telegramConnect || 'Chat with us on Telegram',
      labels,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }) as any
    const invoiceBuffer = await renderToBuffer(element)

    const invoiceNum = record.invoiceNumber || `INV-${record.id.slice(-8).toUpperCase()}`

    // Merge attached PDF diagnostic reports into the invoice
    let finalBuffer: ArrayBuffer
    if (pdfAttachments.length > 0) {
      const mergedPdf = await PDFDocument.load(invoiceBuffer)
      for (const att of pdfAttachments) {
        try {
          const attachedPdf = await PDFDocument.load(att.buffer)
          const pages = await mergedPdf.copyPages(attachedPdf, attachedPdf.getPageIndices())
          for (const page of pages) {
            mergedPdf.addPage(page)
          }
        } catch {
          // Skip corrupted/unreadable PDFs silently
        }
      }
      const saved = await mergedPdf.save()
      finalBuffer = saved.buffer.slice(
        saved.byteOffset,
        saved.byteOffset + saved.byteLength
      ) as ArrayBuffer
    } else {
      finalBuffer = invoiceBuffer.buffer.slice(
        invoiceBuffer.byteOffset,
        invoiceBuffer.byteOffset + invoiceBuffer.byteLength
      ) as ArrayBuffer
    }

    return new NextResponse(finalBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${invoiceNum}.pdf"`,
      },
    })
  } catch (error) {
    return apiError(error, {
      fallback: 'Failed to generate PDF',
      context: { route: 'services/pdf' },
    })
  }
}
