import { NextResponse } from 'next/server'
import { renderToBuffer } from '@react-pdf/renderer'
import '@/features/vehicles/Components/invoice-pdf/fonts'
import { cookies } from 'next/headers'
import { getAuthContext } from '@/lib/get-auth-context'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { QuotePDF } from '@/features/quotes/Components/QuotePDF'
import React from 'react'
import { PDFDocument } from 'pdf-lib'
import { getFeatures } from '@/lib/features'
import { getWrmsLogoDataUri } from '@/lib/wrms-branding'
import { mergeWithDefaults } from '@/features/settings/Schema/invoiceLayoutSchema'
import { readLayoutConfig } from '@/features/settings/Lib/readLayoutConfig'
import { apiError } from '@/lib/api-error'
import { loadLogoDataUri } from '@/lib/logo-data-uri'
import { readStoredFile } from '@/lib/storage'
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
      ...pdfMessages.quote,
      ...pdfMessages.common,
    }

    const { id } = await params

    // The organisation is global -- it is the tenant root and carries no
    // organizationId -- so it stays on the module client and can genuinely run
    // alongside the rest.
    const orgPromise = db.organization.findUnique({
      where: { id: ctx.organizationId },
      select: { name: true },
    })

    // Sequential inside the transaction, not Promise.all. A transaction is one
    // connection running one statement at a time, so the parallelism was
    // already notional once these shared it.
    const [quote, settings] = await withTenant(ctx.organizationId, async (tx) => {
      const quote = await tx.quote.findFirst({
        where: { id, organizationId: ctx.organizationId },
        include: {
          partItems: true,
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
            select: { make: true, model: true, year: true, vin: true, licensePlate: true },
          },
        },
      })
      const settings = await tx.appSetting.findMany({
        where: { organizationId: ctx.organizationId },
      })
      return [quote, settings] as const
    })
    const org = await orgPromise

    if (!quote) {
      return NextResponse.json({ error: 'Quote not found' }, { status: 404 })
    }

    const settingsMap: Record<string, string> = {}
    for (const s of settings) settingsMap[s.key] = s.value

    // Custom tax label override (e.g. "VAT", "MVA", "GST", "MwSt.")
    // The workshop's label, or the named tax components when this document's
    // rate is their combined rate (lib/tax-components).
    const customTaxLabel = taxLineName(
      {
        taxLabel: settingsMap['workshop.taxLabel'],
        taxComponents: settingsMap['workshop.taxComponents'],
      },
      String(quote.taxRate)
    )
    if (customTaxLabel) {
      labels.tax = `${customTaxLabel} ({rate}%)`
    }

    const logoDataUri = await loadLogoDataUri(settingsMap['workshop.logo'])

    // Process attachments for PDF
    const imageAttachments: { fileName: string; dataUri: string; description?: string }[] = []
    const otherAttachments: { fileName: string; fileType: string }[] = []
    const pdfAttachments: { fileName: string; buffer: Buffer }[] = []

    const seenNames = new Set<string>()
    const uniqueAttachments = (quote.attachments || [])
      .filter((att) => att.includeInInvoice !== false)
      .filter((att) => {
        if (seenNames.has(att.fileName)) return false
        seenNames.add(att.fileName)
        return true
      })

    for (const att of uniqueAttachments) {
      if (att.fileType.startsWith('image/')) {
        const buffer = await readStoredFile(att.fileUrl, {
          organizationId: ctx.organizationId,
        }).catch(() => null)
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
        const buffer = await readStoredFile(att.fileUrl, {
          organizationId: ctx.organizationId,
        }).catch(() => null)
        if (buffer) {
          pdfAttachments.push({ fileName: att.fileName, buffer })
        } else {
          otherAttachments.push({ fileName: att.fileName, fileType: att.fileType })
        }
      } else {
        otherAttachments.push({ fileName: att.fileName, fileType: att.fileType })
      }
    }

    // Fetch custom field values for the quote
    const customFieldValues = await withTenant(ctx.organizationId, (tx) =>
      tx.customFieldValue.findMany({
        where: { entityId: quote.id, entityType: 'quote' },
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

    // Check if WRMS Pro branding should be shown
    const features = await getFeatures(ctx.organizationId)
    let wrmsLogoDataUri: string | undefined
    if (!features.brandingRemoved) {
      wrmsLogoDataUri = await getWrmsLogoDataUri()
    }

    // Fetch layout config for quotes
    const layoutConfigSetting = await withTenant(ctx.organizationId, (tx) =>
      tx.appSetting.findUnique({
        where: {
          organizationId_key: { organizationId: ctx.organizationId, key: 'quote.layoutConfig' },
        },
      })
    )
    const layoutConfig = mergeWithDefaults(
      readLayoutConfig(layoutConfigSetting?.value, 'quote.layoutConfig')
    )

    const template = {
      primaryColor:
        settingsMap['quote.primaryColor'] || settingsMap['invoice.primaryColor'] || '#d97706',
      fontFamily:
        settingsMap['quote.fontFamily'] || settingsMap['invoice.fontFamily'] || 'Helvetica',
      showLogo: settingsMap['invoice.showLogo'] !== 'false',
      showCompanyName: settingsMap['invoice.showCompanyName'] !== 'false',
      headerStyle:
        settingsMap['quote.headerStyle'] || settingsMap['invoice.headerStyle'] || 'standard',
      logoSize: Number(settingsMap['quote.logoSize']) || 100,
    }

    const element = React.createElement(QuotePDF, {
      data: serialiseDecimals(quote),
      workshop: {
        name: org?.name || '',
        address: settingsMap['workshop.address'] || '',
        phone: settingsMap['workshop.phone'] || '',
        email: settingsMap['workshop.email'] || '',
        slogan: settingsMap['workshop.slogan'] || '',
        orgNumber: settingsMap['invoice.orgNumber'] || '',
        orgNumberLabel:
          settingsMap['workshop.orgNumberLabel'] || settingsMap['invoice.orgNumberLabel'] || '',
      },
      supplier: {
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
      },
      currencyCode: settingsMap['workshop.currencyCode'] || 'AUD',
      currencyFormat: (settingsMap['workshop.currencyFormat'] === 'code' ? 'code' : 'symbol') as
        | 'symbol'
        | 'code',
      logoDataUri,
      wrmsLogoDataUri,
      dateFormat: settingsMap['workshop.dateFormat'] || undefined,
      timezone: settingsMap['workshop.timezone'] || undefined,
      template,
      imageAttachments,
      otherAttachments,
      pdfAttachmentNames: pdfAttachments.map((a) => a.fileName),
      customFields,
      labels,
      layoutConfig,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }) as any
    const quoteBuffer = await renderToBuffer(element)

    const quoteNum = quote.quoteNumber || `QT-${quote.id.slice(-8).toUpperCase()}`

    // Merge attached PDFs into the quote PDF
    let finalBuffer: ArrayBuffer
    if (pdfAttachments.length > 0) {
      const mergedPdf = await PDFDocument.load(quoteBuffer)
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
      finalBuffer = quoteBuffer.buffer.slice(
        quoteBuffer.byteOffset,
        quoteBuffer.byteOffset + quoteBuffer.byteLength
      ) as ArrayBuffer
    }

    return new NextResponse(finalBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${quoteNum}.pdf"`,
      },
    })
  } catch (error) {
    return apiError(error, {
      fallback: 'Failed to generate PDF',
      context: { route: 'quotes/pdf' },
    })
  }
}
