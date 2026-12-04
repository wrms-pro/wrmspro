/**
 * Shared invoice PDF builder.
 *
 * This helper renders an invoice PDF for a given service record id. It is used
 * by both the public share-token PDF route and the customer-portal session PDF
 * route. The caller is responsible for verifying that the requester is allowed
 * to access the record; this helper takes the organisation that authorisation
 * resolved to and reads nothing outside it, so a mismatch yields null rather
 * than another workshop's invoice.
 *
 * The file is intentionally long because building the PDF requires:
 *   - loading the service record with all related items
 *   - loading findings and custom fields
 *   - loading workshop settings, organization info and the layout config
 *   - resolving the customer locale and PDF translations
 *   - reading the workshop logo from disk and converting it to a data URI
 *   - optionally generating a Telegram QR code
 *   - resolving WRMS Pro branding visibility
 *   - constructing the InvoicePDF React element and rendering it to a buffer
 *
 * Splitting these into separate modules would just spread the same logic
 * across multiple files without making it easier to read, so they live here
 * with a couple of small internal helpers.
 */

import { renderToBuffer } from '@react-pdf/renderer'
import { registerFonts } from '@/features/vehicles/Components/invoice-pdf/fonts'
import React from 'react'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { InvoicePDF } from '@/features/vehicles/Components/InvoicePDF'
import { getFeatures } from '@/lib/features'
import { getWrmsLogoDataUri } from '@/lib/wrms-branding'
import { formatDateForPdf } from '@/lib/format'
import { mergeWithDefaults } from '@/features/settings/Schema/invoiceLayoutSchema'
import { readLayoutConfig } from '@/features/settings/Lib/readLayoutConfig'
import { resolveCustomerLocale } from '@/i18n/locale-from-request'
import { sumPayments, effectiveTotal } from '@/features/invoices/Lib/invoiceAmounts'
import { readInvoiceSettings } from '@/features/invoices/Lib/invoiceSettings'
import { loadLogoDataUri } from '@/lib/logo-data-uri'
import { type DecimalLike } from '@/lib/money-prisma'
import { serialiseDecimals } from '@/lib/serialise-decimals'
import { taxLineName } from '@/lib/tax-components'

type PdfMessages = Record<string, Record<string, string>>

async function loadPdfMessages(locale: string): Promise<PdfMessages> {
  try {
    return (await import(`../../../../messages/${locale}/pdf.json`)).default
  } catch {
    return (await import(`../../../../messages/en/pdf.json`)).default
  }
}

export async function buildInvoicePdfBuffer(
  orgId: string,
  serviceRecordId: string,
  acceptLanguageHeader: string | null
): Promise<{ buffer: Uint8Array; filename: string } | null> {
  // The record and its invoice row in one transaction: two halves of one
  // document, and a total read a moment apart from the number that labels
  // it can disagree with it.
  //
  // The record lookup is scoped, not by id alone. This helper used to trust
  // its caller completely; it now takes the organisation that authorisation
  // resolved to and reads nothing outside it.
  const found = await withTenant(orgId, async (tx) => {
    const record = await tx.serviceRecord.findFirst({
      where: { id: serviceRecordId, organizationId: orgId },
      include: {
        partItems: true,
        laborItems: true,
        payments: { orderBy: { date: 'desc' } },
        // Linked technician (FK) is the source of truth for the tech name;
        // the legacy `techName` string is only a fallback for old records.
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
    })

    if (!record) return null

    // Phase 3: Fetch the new Invoice model row
    const invoice = await tx.invoice.findUnique({
      where: { serviceRecordId: record.id },
    })

    return { record, invoice }
  })

  if (!found) return null
  const { record, invoice } = found

  // Resolve locale + load PDF translations
  const locale = await resolveCustomerLocale(orgId, acceptLanguageHeader)
  const pdfMessages = await loadPdfMessages(locale)
  const labels = {
    ...pdfMessages.invoice,
    ...pdfMessages.common,
  }

  // Findings, custom fields, issued design snapshot, and member signature
  const [findings, customFieldValues, issuedDesignSnapshot, fallbackSignature] = await withTenant(
    orgId,
    async (tx) => {
      const findings = await tx.vehicleFinding.findMany({
        where: { serviceRecordId: record.id, status: { not: 'resolved' } },
        select: { description: true, severity: true, notes: true },
        orderBy: { createdAt: 'desc' },
      })

      const customFieldValues = await tx.customFieldValue.findMany({
        where: { entityId: record.id, entityType: 'service_record' },
        include: {
          field: { select: { label: true, fieldType: true, isActive: true, sortOrder: true } },
        },
        orderBy: { field: { sortOrder: 'asc' } },
      })

      const issuedSnap = record.issuedDesignSnapshotId
        ? await tx.documentDesignSnapshot.findUnique({
            where: { id: record.issuedDesignSnapshotId },
            select: { config: true },
          })
        : null

      const sig = await tx.memberSignature.findFirst({
        where: { organizationId: orgId },
        orderBy: { updatedAt: 'desc' },
        select: { signatureData: true },
      })

      return [findings, customFieldValues, issuedSnap, sig] as const
    }
  )

  const customFields = customFieldValues
    .filter((v) => v.field.isActive && v.value)
    .map((v) => ({
      fieldId: v.fieldId,
      label: v.field.label,
      value: v.value,
      fieldType: v.field.fieldType,
    }))

  // The organisation is the tenant root -- no organizationId of its own, no
  // policy -- so it stays on the module client and keeps its head start.
  const orgPromise = db.organization.findUnique({
    where: { id: orgId },
    select: { name: true, portalSlug: true },
  })

  const settings = await withTenant(orgId, (tx) =>
    tx.appSetting.findMany({
      where: { organizationId: orgId },
    })
  )
  const org = await orgPromise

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
    String(invoice?.taxRate ?? record.taxRate)
  )
  if (customTaxLabel) {
    labels.tax = `${customTaxLabel} ({rate}%)`
  }
  // A document that charges tax is a tax invoice. Australian GST-registered
  // businesses must say so on it (ATO); a tax-free invoice keeps the plain title.
  if (Number(invoice?.taxRate ?? record.taxRate) > 0 && labels.taxTitle) {
    labels.title = labels.taxTitle
  }

  const logoDataUri = await loadLogoDataUri(settingsMap['workshop.logo'])

  const invoiceSettings = readInvoiceSettings(settingsMap)

  const pdfDateFormat = settingsMap['workshop.dateFormat'] || undefined
  const pdfTimezone = settingsMap['workshop.timezone'] || undefined

  const paidFromPayments = sumPayments(record.payments).toNumber()
  const billedTotal = effectiveTotal(record).toNumber()
  const totalPaidForPdf = record.manuallyPaid ? billedTotal : paidFromPayments

  const paymentSummary =
    record.payments.length > 0 || record.manuallyPaid
      ? {
          totalPaid: totalPaidForPdf,
          payments: record.payments.map(
            (p: { amount: DecimalLike | number; date: Date; method: string }) => ({
              amount: Number(p.amount),
              date: formatDateForPdf(p.date, pdfDateFormat, pdfTimezone),
              method: p.method,
            })
          ),
        }
      : undefined

  // Layout config comes out of the settings already read: app_settings is
  // unique on (organizationId, key) and the findMany above filters on the
  // organisation alone, so this row was already in hand. It used to be a
  // second round trip for it.
  const issuedDataObj =
    record.issuedData && typeof record.issuedData === 'object' && !Array.isArray(record.issuedData)
      ? (record.issuedData as Record<string, unknown>)
      : null
  const snapConfig =
    issuedDesignSnapshot?.config &&
    typeof issuedDesignSnapshot.config === 'object' &&
    !Array.isArray(issuedDesignSnapshot.config)
      ? (issuedDesignSnapshot.config as Record<string, unknown>)
      : null

  const rawLayoutInput =
    typeof snapConfig?.layoutConfig === 'string'
      ? snapConfig.layoutConfig
      : Array.isArray(snapConfig?.sections)
        ? JSON.stringify({ sections: snapConfig.sections })
        : settingsMap['invoice.layoutConfig']

  const layoutConfig = mergeWithDefaults(readLayoutConfig(rawLayoutInput, 'invoice.layoutConfig'))

  const template = {
    primaryColor:
      (typeof snapConfig?.primaryColor === 'string' && snapConfig.primaryColor) ||
      settingsMap['invoice.primaryColor'] ||
      '#d97706',
    fontFamily:
      (typeof snapConfig?.fontFamily === 'string' && snapConfig.fontFamily) ||
      settingsMap['invoice.fontFamily'] ||
      'Helvetica',
    showLogo:
      typeof snapConfig?.showLogo === 'boolean'
        ? snapConfig.showLogo
        : settingsMap['invoice.showLogo'] !== 'false',
    showCompanyName:
      typeof snapConfig?.showCompanyName === 'boolean'
        ? snapConfig.showCompanyName
        : settingsMap['invoice.showCompanyName'] !== 'false',
    headerStyle:
      (typeof snapConfig?.headerStyle === 'string' && snapConfig.headerStyle) ||
      settingsMap['invoice.headerStyle'] ||
      'standard',
    logoSize: Number(settingsMap['invoice.logoSize']) || 100,
    layoutConfig,
  }

  // Check if WRMS Pro branding should be shown
  const features = await getFeatures(orgId)
  let wrmsLogoDataUri: string | undefined
  if (!features.brandingRemoved) {
    wrmsLogoDataUri = await getWrmsLogoDataUri()
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
  const portalSlug = org?.portalSlug
  const portalEnabled = settingsMap['portal.enabled'] === 'true'
  const portalUrl = portalEnabled ? `${appUrl}/portal/${portalSlug || orgId}` : undefined

  // Generate Telegram QR if the telegram_qr section is visible in layout
  let telegramQrDataUri: string | undefined
  const telegramBotUsername = settingsMap['telegram.botUsername']
  const telegramQrVisible = layoutConfig.sections.some(
    (s: { id: string; visible: boolean }) => s.id === 'telegram_qr' && s.visible
  )
  if (telegramBotUsername && telegramQrVisible) {
    const { generateQrDataUri } = await import('@/lib/qr')
    telegramQrDataUri = await generateQrDataUri(`https://t.me/${telegramBotUsername}`, 200)
  }

  const signatureDataUri =
    (typeof issuedDataObj?.signatureData === 'string' && issuedDataObj.signatureData) ||
    fallbackSignature?.signatureData ||
    null

  const element = React.createElement(InvoicePDF, {
    // The PDF renders these figures; a Decimal reaching a currency
    // formatter that expects a number prints as [object Object].
    data: serialiseDecimals({ ...record, ...invoice, id: record.id, customFields, findings }),
    workshop: {
      name:
        (typeof issuedDataObj?.workshopName === 'string' && issuedDataObj.workshopName) ||
        org?.name ||
        '',
      address:
        (typeof issuedDataObj?.workshopAddress === 'string' && issuedDataObj.workshopAddress) ||
        settingsMap['workshop.address'] ||
        '',
      phone:
        (typeof issuedDataObj?.workshopPhone === 'string' && issuedDataObj.workshopPhone) ||
        settingsMap['workshop.phone'] ||
        '',
      email:
        (typeof issuedDataObj?.workshopEmail === 'string' && issuedDataObj.workshopEmail) ||
        settingsMap['workshop.email'] ||
        '',
      slogan:
        (typeof issuedDataObj?.workshopSlogan === 'string' && issuedDataObj.workshopSlogan) ||
        settingsMap['workshop.slogan'] ||
        '',
    },
    invoiceSettings: {
      ...invoiceSettings,
      ...(typeof issuedDataObj?.footerNote === 'string' && issuedDataObj.footerNote
        ? { footerNote: issuedDataObj.footerNote }
        : {}),
    },
    paymentSummary,
    logoDataUri,
    template,
    wrmsLogoDataUri,
    portalUrl,
    telegramQrDataUri,
    telegramLabel: labels?.telegramConnect || 'Chat with us on Telegram',
    signatureDataUri,
    labels,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any
  registerFonts()
  const buffer = await renderToBuffer(element)

  const finalInvoiceNum =
    invoice?.invoiceNumber ||
    record.invoiceNumber ||
    `INV-${(invoice?.id || record.id).slice(-8).toUpperCase()}`

  return {
    buffer,
    filename: `${finalInvoiceNum}.pdf`,
  }
}
