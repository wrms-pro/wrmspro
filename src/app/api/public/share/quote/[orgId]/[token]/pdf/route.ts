import { NextResponse } from 'next/server'
import { renderToBuffer } from '@react-pdf/renderer'
import '@/features/vehicles/Components/invoice-pdf/fonts'
import { headers } from 'next/headers'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { QuotePDF } from '@/features/quotes/Components/QuotePDF'
import React from 'react'
import { PDFDocument } from 'pdf-lib'
import { getFeatures } from '@/lib/features'
import { getWrmsLogoDataUri } from '@/lib/wrms-branding'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { mergeWithDefaults } from '@/features/settings/Schema/invoiceLayoutSchema'
import { readLayoutConfig } from '@/features/settings/Lib/readLayoutConfig'
import { resolveCustomerLocale } from '@/i18n/locale-from-request'
import { apiError } from '@/lib/api-error'
import { loadLogoDataUri } from '@/lib/logo-data-uri'
import { readStoredFile } from '@/lib/storage'
import { rateLimit } from '@/lib/rate-limit'
import { serialiseDecimals } from '@/lib/serialise-decimals'
import { findSharedDocument } from '@/lib/share-link.server'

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

    const shared = await findSharedDocument('quote', token, orgId)
    if (!shared) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    if (!shared.open) {
      return NextResponse.json({ error: 'Share link expired' }, { status: 410 })
    }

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
      ...pdfMessages.quote,
      ...pdfMessages.common,
    }

    // Each read declares the tenant where it stands rather than the handler
    // being enclosed: this route returns early on a missing quote and ends by
    // laying out a PDF and reading attachments off disk, none of which is
    // worth holding a connection open across.
    const quote = await withTenant(orgId, (tx) =>
      tx.quote.findFirst({
        where: { publicToken: token, organizationId: orgId },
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
    )

    if (!quote) {
      return NextResponse.json({ error: 'Quote not found' }, { status: 404 })
    }

    // The organisation is the tenant root -- no organizationId of its own, no
    // policy -- so it stays on the module client and keeps its head start.
    const orgPromise = db.organization.findUnique({
      where: { id: orgId },
      select: { name: true, portalSlug: true },
    })

    const settings = await withTenant(orgId, (tx) =>
      tx.appSetting.findMany({ where: { organizationId: orgId } })
    )
    const org = await orgPromise

    const settingsMap: Record<string, string> = {}
    for (const s of settings) settingsMap[s.key] = s.value

    // Custom tax label override (e.g. "VAT", "MVA", "GST", "MwSt.")
    const customTaxLabel = settingsMap['workshop.taxLabel']?.trim()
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
        const buffer = await readStoredFile(att.fileUrl, { organizationId: orgId }).catch(
          () => null
        )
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
        const buffer = await readStoredFile(att.fileUrl, { organizationId: orgId }).catch(
          () => null
        )
        if (buffer) {
          pdfAttachments.push({ fileName: att.fileName, buffer })
        } else {
          otherAttachments.push({ fileName: att.fileName, fileType: att.fileType })
        }
      } else {
        otherAttachments.push({ fileName: att.fileName, fileType: att.fileType })
      }
    }

    // Fetch custom field values and workshop member signature for the quote
    const [customFieldValues, sigRow] = await withTenant(orgId, async (tx) => {
      const cfs = await tx.customFieldValue.findMany({
        where: { entityId: quote.id, entityType: 'quote' },
        include: {
          field: { select: { label: true, fieldType: true, isActive: true, sortOrder: true } },
        },
        orderBy: { field: { sortOrder: 'asc' } },
      })
      const sig = await tx.memberSignature.findFirst({
        where: { organizationId: orgId },
        orderBy: { updatedAt: 'desc' },
        select: { signatureData: true },
      })
      return [cfs, sig] as const
    })

    const customFields = customFieldValues
      .filter((v) => v.field.isActive && v.value)
      .map((v) => ({
        fieldId: v.fieldId,
        label: v.field.label,
        value: v.value,
        fieldType: v.field.fieldType,
      }))

    const features = await getFeatures(orgId)
    let wrmsLogoDataUri: string | undefined
    if (!features.brandingRemoved) {
      wrmsLogoDataUri = await getWrmsLogoDataUri()
    }

    // Layout config comes out of the settings already read: app_settings is
    // unique on (organizationId, key) and the findMany above filters on the
    // organisation alone, so this row was already in hand. It used to be a
    // second round trip for it.
    const layoutConfig = mergeWithDefaults(
      readLayoutConfig(settingsMap['quote.layoutConfig'], 'quote.layoutConfig')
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

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
    const portalSlug = org?.portalSlug
    const portalEnabled = settingsMap['portal.enabled'] === 'true'
    const portalUrl = portalEnabled ? `${appUrl}/portal/${portalSlug || orgId}` : undefined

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
      currencyCode: settingsMap['workshop.currencyCode'] || 'AUD',
      currencyFormat: (settingsMap['workshop.currencyFormat'] === 'code' ? 'code' : 'symbol') as
        | 'symbol'
        | 'code',
      logoDataUri,
      wrmsLogoDataUri,
      dateFormat: settingsMap['workshop.dateFormat'] || undefined,
      timezone: settingsMap['workshop.timezone'] || undefined,
      template,
      portalUrl,
      imageAttachments,
      otherAttachments,
      pdfAttachmentNames: pdfAttachments.map((a) => a.fileName),
      customFields,
      labels,
      layoutConfig,
      signatureDataUri: sigRow?.signatureData ?? null,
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
      context: { route: 'share/quote/pdf' },
    })
  }
}
