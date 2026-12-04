'use server'

import { db } from '@/lib/db'
import { sendOrgMail, getOrgFromAddress } from '@/lib/email'
import { wrapEmail, emailButton } from '@/lib/email-layout'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { renderToBuffer } from '@react-pdf/renderer'
import '@/features/vehicles/Components/invoice-pdf/fonts'
import React from 'react'
import { loadLogoDataUri } from '@/lib/logo-data-uri'
import { QuotePDF } from '@/features/quotes/Components/QuotePDF'
import { InvoicePDF } from '@/features/vehicles/Components/InvoicePDF'
import { InspectionPDF } from '@/features/inspections/Components/InspectionPDF'
import { getFeatures } from '@/lib/features'
import { getWrmsLogoDataUri } from '@/lib/wrms-branding'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { requireFeature } from '@/lib/features'
import { demoGuard } from '@/lib/demo'
import { serialiseDecimals } from '@/lib/serialise-decimals'
import { appUrl } from '@/lib/app-url'
import { escapeHtml } from '@/lib/escape-html'
import { taxLineName } from '@/lib/tax-components'
import { renderEmailTemplate } from '../Lib/emailTemplates'
import { loadEmailTemplate } from '../Lib/loadEmailTemplate'
import { randomBytes } from 'node:crypto'

async function getWorkshopSettings(organizationId: string) {
  const orgPromise = db.organization.findUnique({
    where: { id: organizationId },
    select: { name: true },
  })

  const settings = await withTenant(organizationId, (tx) =>
    tx.appSetting.findMany({
      where: {
        organizationId,
        key: {
          in: [
            'workshop.address',
            'workshop.phone',
            'workshop.email',
            'workshop.logo',
            'workshop.currencyCode',
            'workshop.currencyFormat',
            'workshop.emailFromName',
            'workshop.emailEnabled',
            'email.attachPdf',
            'workshop.unitSystem',
            'workshop.taxLabel',
            'workshop.taxComponents',
            'invoice.primaryColor',
            'invoice.fontFamily',
            'invoice.showLogo',
            'invoice.showCompanyName',
            'invoice.headerStyle',
          ],
        },
      },
    })
  )
  const org = await orgPromise

  const map: Record<string, string> = {}
  for (const s of settings) map[s.key] = s.value
  map['workshop.name'] = org?.name || ''
  return map
}

export async function sendQuoteEmail(input: {
  quoteId: string
  recipientEmail: string
  message?: string
}) {
  return withAuth(
    async ({ organizationId }) => {
      demoGuard()
      await requireFeature(organizationId, 'smtp')

      const { quoteId, recipientEmail, message } = input

      // Three phases. Reading is the only part that belongs in a transaction:
      // laying out a PDF and waiting on an SMTP server are not things to do
      // while holding one of the pool's ten connections open.
      const quote = await withTenant(organizationId, (tx) =>
        tx.quote.findFirst({
          where: { id: quoteId, organizationId },
          include: {
            partItems: true,
            laborItems: true,
            customer: {
              select: { name: true, email: true, phone: true, address: true, company: true },
            },
            vehicle: {
              select: { make: true, model: true, year: true, vin: true, licensePlate: true },
            },
          },
        })
      )
      if (!quote) throw new Error('Quote not found')

      const settings = await getWorkshopSettings(organizationId)
      if (settings['workshop.emailEnabled'] === 'false') {
        throw new Error('Email sending is disabled. Enable it in Settings.')
      }

      const logoDataUri = await loadLogoDataUri(settings['workshop.logo'])
      const currencyCode = settings['workshop.currencyCode'] || 'AUD'
      const currencyFormat: 'symbol' | 'code' =
        settings['workshop.currencyFormat'] === 'code' ? 'code' : 'symbol'
      const fromName = settings['workshop.emailFromName'] || settings['workshop.name'] || 'Workshop'

      const template = {
        primaryColor: settings['invoice.primaryColor'] || '#d97706',
        fontFamily: settings['invoice.fontFamily'] || 'Helvetica',
        showLogo: settings['invoice.showLogo'] !== 'false',
        showCompanyName: settings['invoice.showCompanyName'] !== 'false',
        headerStyle: settings['invoice.headerStyle'] || 'standard',
      }

      const attachPdf = settings['email.attachPdf'] !== 'false'
      let pdfBuffer: Uint8Array | null = null
      if (attachPdf) {
        const element = React.createElement(QuotePDF, {
          data: serialiseDecimals(quote),
          workshop: {
            name: settings['workshop.name'] || '',
            address: settings['workshop.address'] || '',
            phone: settings['workshop.phone'] || '',
            email: settings['workshop.email'] || '',
          },
          currencyCode,
          currencyFormat,
          logoDataUri,
          template,
        }) as any // eslint-disable-line @typescript-eslint/no-explicit-any
        pdfBuffer = await renderToBuffer(element)
      }

      let publicToken = quote.publicToken
      if (!publicToken) {
        publicToken = randomBytes(24).toString('hex')
        await withTenant(organizationId, (tx) =>
          tx.quote.update({ where: { id: quoteId }, data: { publicToken } })
        )
      }
      const quotePublicLink = appUrl(`/share/quote/${organizationId}/${publicToken}`)
      const quoteNum = quote.quoteNumber || `QT-${quote.id.slice(-8).toUpperCase()}`

      const from = await getOrgFromAddress(organizationId)

      // The workshop's own wording (Settings -> Email templates), or the
      // built-in one. The heading and the attachment stay as they are.
      const wording = renderEmailTemplate(await loadEmailTemplate(organizationId, 'quoteSent'), {
        quoteNumber: quoteNum,
        quoteTitle: quote.title,
        customerName: quote.customer?.name ?? '',
        companyName: fromName,
        message: message ?? '',
      })

      await sendOrgMail(organizationId, {
        from,
        to: recipientEmail,
        subject: wording.subject,
        html: wrapEmail(
          `
            <h2>Quote ${escapeHtml(quoteNum)}</h2>
            ${wording.html}
            <p style="margin-top: 24px; text-align: center;">${emailButton('View Quote Online', quotePublicLink)}</p>
          `,
          {
            headerText: 'Your Quote is Ready',
            primaryColor: template.primaryColor,
            workshopName: fromName,
            workshopPhone: settings['workshop.phone'],
            previewText: attachPdf
              ? `Quote ${quoteNum} from ${fromName} is attached.`
              : `View your quote ${quoteNum} from ${fromName} online.`,
          }
        ),
        ...(pdfBuffer
          ? {
              attachments: [
                {
                  filename: `${quoteNum}.pdf`,
                  content: Buffer.from(pdfBuffer),
                },
              ],
            }
          : {}),
      })

      // Only once the mail is away. If the send throws, the quote keeps the
      // status it had -- which is what the enclosing transaction used to
      // achieve by rolling the update back.
      await withTenant(organizationId, (tx) =>
        tx.quote.update({
          where: { id: quoteId },
          data: {
            sentAt: quote.sentAt ?? new Date(),
            ...(quote.status !== 'accepted' && quote.status !== 'converted'
              ? { status: 'sent' }
              : {}),
          },
        })
      )

      return { sent: true, quoteId, recipientEmail }
    },
    {
      requiredPermissions: [{ action: PermissionAction.UPDATE, subject: PermissionSubject.QUOTES }],
      audit: ({ result }) => ({
        action: 'email.sendQuote',
        entity: 'Quote',
        entityId: result.quoteId,
        details: { key: 'email_sendQuote', params: { recipient: result.recipientEmail } },
        metadata: { quoteId: result.quoteId, recipientEmail: result.recipientEmail },
      }),
    }
  )
}

export async function sendNotificationEmail(input: {
  recipientEmail: string
  subject: string
  body: string
}) {
  return withAuth(async ({ organizationId }) => {
    demoGuard()
    await requireFeature(organizationId, 'smtp')

    const settings = await getWorkshopSettings(organizationId)
    if (settings['workshop.emailEnabled'] === 'false') {
      throw new Error('Email sending is disabled. Enable it in Settings.')
    }

    const fromName = settings['workshop.emailFromName'] || settings['workshop.name'] || 'Workshop'
    const from = await getOrgFromAddress(organizationId)

    // The typed subject and message go through the workshop's "Customer
    // message" template, which escapes them: the message used to be written
    // into the HTML as-is.
    const wording = renderEmailTemplate(
      await loadEmailTemplate(organizationId, 'customerMessage'),
      {
        subject: input.subject,
        message: input.body,
        companyName: fromName,
      }
    )

    await sendOrgMail(organizationId, {
      from,
      to: input.recipientEmail,
      subject: wording.subject,
      html: wrapEmail(wording.html, {
        headerText: wording.subject,
        primaryColor: settings['invoice.primaryColor'] || undefined,
        workshopName: fromName,
        workshopPhone: settings['workshop.phone'],
        previewText: wording.subject,
      }),
    })

    return { sent: true }
  })
}

/** Title and tax line for the emailed invoice PDF, matching the downloaded one. */
function emailInvoiceLabels(
  settings: Record<string, string>,
  taxRate: unknown
): Record<string, string> {
  const labels: Record<string, string> = {}
  if (Number(taxRate) > 0) labels.title = 'TAX INVOICE'
  const name = taxLineName(
    { taxLabel: settings['workshop.taxLabel'], taxComponents: settings['workshop.taxComponents'] },
    String(taxRate)
  )
  if (name) labels.tax = `${name} ({rate}%)`
  return labels
}

export async function sendInvoiceEmail(input: {
  serviceRecordId: string
  recipientEmail: string
  message?: string
}) {
  return withAuth(
    async ({ organizationId }) => {
      demoGuard()
      await requireFeature(organizationId, 'smtp')

      const { serviceRecordId, recipientEmail, message } = input

      // The read is the transaction; the PDF and the send are not.
      const record = await withTenant(organizationId, (tx) =>
        tx.serviceRecord.findFirst({
          where: { id: serviceRecordId, organizationId },
          include: {
            partItems: true,
            laborItems: true,
            customer: {
              select: { name: true, email: true, phone: true, address: true, company: true },
            },
            vehicle: {
              include: {
                customer: {
                  select: { name: true, email: true, phone: true, address: true, company: true },
                },
              },
            },
          },
        })
      )
      if (!record) throw new Error('Service record not found')

      const settings = await getWorkshopSettings(organizationId)
      if (settings['workshop.emailEnabled'] === 'false') {
        throw new Error('Email sending is disabled. Enable it in Settings.')
      }

      const logoDataUri = await loadLogoDataUri(settings['workshop.logo'])
      const currencyCode = settings['workshop.currencyCode'] || 'AUD'
      const currencyFormat: 'symbol' | 'code' =
        settings['workshop.currencyFormat'] === 'code' ? 'code' : 'symbol'
      const fromName = settings['workshop.emailFromName'] || settings['workshop.name'] || 'Workshop'

      const invoiceTemplate = {
        primaryColor: settings['invoice.primaryColor'] || '#d97706',
        fontFamily: settings['invoice.fontFamily'] || 'Helvetica',
        showLogo: settings['invoice.showLogo'] !== 'false',
        showCompanyName: settings['invoice.showCompanyName'] !== 'false',
        headerStyle: settings['invoice.headerStyle'] || 'standard',
      }

      const attachPdf = settings['email.attachPdf'] !== 'false'
      let pdfBuffer: Uint8Array | null = null
      if (attachPdf) {
        const element = React.createElement(InvoicePDF, {
          data: serialiseDecimals(record),
          workshop: {
            name: settings['workshop.name'] || '',
            address: settings['workshop.address'] || '',
            phone: settings['workshop.phone'] || '',
            email: settings['workshop.email'] || '',
          },
          invoiceSettings: {
            currencyCode,
            currencyFormat,
            unitSystem: settings['workshop.unitSystem'] || 'metric',
          },
          // The same title and tax line as the downloaded PDF: this copy used to
          // go out with no labels, so it always said "INVOICE" and a bare "Tax"
          // even when the download said TAX INVOICE and GST (ABN ...).
          labels: emailInvoiceLabels(settings, record.taxRate),
          logoDataUri,
          template: invoiceTemplate,
        }) as any // eslint-disable-line @typescript-eslint/no-explicit-any
        pdfBuffer = await renderToBuffer(element)
      }
      const invoiceNum = record.invoiceNumber || `INV-${record.id.slice(-8).toUpperCase()}`

      // Ensure a trackable public token exists when attaching PDF is turned off or sharing online
      let publicToken = record.publicToken
      if (!publicToken && !attachPdf) {
        publicToken = randomBytes(24).toString('hex')
        await withTenant(organizationId, (tx) =>
          tx.serviceRecord.update({
            where: { id: serviceRecordId },
            data: { publicToken, sharedAt: new Date() },
          })
        )
      }
      await withTenant(organizationId, (tx) =>
        tx.serviceRecord.update({
          where: { id: serviceRecordId },
          data: { sentAt: record.sentAt ?? new Date() },
        })
      )

      // Build public invoice link if token exists
      // appUrl rather than the inline expression this replaced, which read
      // `A || B ? https://${B} : localhost` -- so with NEXT_PUBLIC_APP_URL set
      // and no VERCEL_URL (every non-Vercel host) the button linked to
      // https://undefined/share/...
      const publicLink = publicToken
        ? appUrl(`/share/invoice/${organizationId}/${publicToken}`)
        : null

      const from = await getOrgFromAddress(organizationId)

      const wording = renderEmailTemplate(await loadEmailTemplate(organizationId, 'invoiceSent'), {
        invoiceNumber: invoiceNum,
        jobTitle: record.title,
        customerName: record.customer?.name ?? record.vehicle?.customer?.name ?? '',
        companyName: fromName,
        message: message ?? '',
      })

      await sendOrgMail(organizationId, {
        from,
        to: recipientEmail,
        subject: wording.subject,
        html: wrapEmail(
          `
            <h2>Invoice ${escapeHtml(invoiceNum)}</h2>
            ${wording.html}
            ${publicLink ? `<p style="margin-top: 24px; text-align: center;">${emailButton('View Invoice Online', publicLink)}</p>` : ''}
          `,
          {
            headerText: 'Your Invoice is Ready',
            primaryColor: invoiceTemplate.primaryColor,
            workshopName: fromName,
            workshopPhone: settings['workshop.phone'],
            previewText: pdfBuffer
              ? `Invoice ${invoiceNum} from ${fromName} is attached.`
              : `View your invoice ${invoiceNum} from ${fromName} online.`,
          }
        ),
        ...(pdfBuffer
          ? {
              attachments: [
                {
                  filename: `${invoiceNum}.pdf`,
                  content: Buffer.from(pdfBuffer),
                },
              ],
            }
          : {}),
      })

      return { sent: true, serviceRecordId, recipientEmail }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'email.sendInvoice',
        entity: 'ServiceRecord',
        entityId: result.serviceRecordId,
        details: { key: 'email_sendInvoice', params: { recipient: result.recipientEmail } },
        metadata: {
          serviceRecordId: result.serviceRecordId,
          recipientEmail: result.recipientEmail,
        },
      }),
    }
  )
}

export async function sendInspectionEmail(input: {
  inspectionId: string
  recipientEmail: string
  message?: string
}) {
  return withAuth(
    async ({ organizationId }) => {
      demoGuard()
      await requireFeature(organizationId, 'smtp')

      const { inspectionId, recipientEmail, message } = input

      // The organisation is the tenant root -- no organizationId of its own,
      // no policy -- so it stays on the module client and keeps its head start.
      const orgPromise = db.organization.findUnique({
        where: { id: organizationId },
        select: { name: true },
      })

      // The read is the transaction; the PDF and the send are not.
      const inspection = await withTenant(organizationId, (tx) =>
        tx.inspection.findFirst({
          where: { id: inspectionId, organizationId },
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
            template: { select: { name: true } },
            items: { orderBy: { sortOrder: 'asc' } },
          },
        })
      )
      const org = await orgPromise
      if (!inspection) throw new Error('Inspection not found')

      const settings = await getWorkshopSettings(organizationId)
      if (settings['workshop.emailEnabled'] === 'false') {
        throw new Error('Email sending is disabled. Enable it in Settings.')
      }

      const logoDataUri = await loadLogoDataUri(settings['workshop.logo'])
      const fromName = settings['workshop.emailFromName'] || settings['workshop.name'] || 'Workshop'

      const features = await getFeatures(organizationId)
      let wrmsLogoDataUri: string | undefined
      if (!features.brandingRemoved) {
        wrmsLogoDataUri = await getWrmsLogoDataUri()
      }

      const template = {
        primaryColor: settings['invoice.primaryColor'] || '#d97706',
        fontFamily: settings['invoice.fontFamily'] || 'Helvetica',
        showLogo: settings['invoice.showLogo'] !== 'false',
        showCompanyName: settings['invoice.showCompanyName'] !== 'false',
        headerStyle: settings['invoice.headerStyle'] || 'standard',
      }

      const element = React.createElement(InspectionPDF, {
        data: inspection,
        workshop: {
          name: org?.name || '',
          address: settings['workshop.address'] || '',
          phone: settings['workshop.phone'] || '',
          email: settings['workshop.email'] || '',
        },
        logoDataUri,
        wrmsLogoDataUri,
        dateFormat: settings['workshop.dateFormat'] || undefined,
        timezone: settings['workshop.timezone'] || undefined,
        template,
      }) as any // eslint-disable-line @typescript-eslint/no-explicit-any
      const pdfBuffer = await renderToBuffer(element)

      const vehicleName = `${inspection.vehicle.year} ${inspection.vehicle.make} ${inspection.vehicle.model}`
      const fileName = `Inspection-${vehicleName}.pdf`

      // Build public link if token exists
      // appUrl: see the same fix in sendInvoiceEmail.
      const publicLink = inspection.publicToken
        ? appUrl(`/share/inspection/${organizationId}/${inspection.publicToken}`)
        : null

      const from = await getOrgFromAddress(organizationId)

      const wording = renderEmailTemplate(
        await loadEmailTemplate(organizationId, 'inspectionSent'),
        {
          vehicle: vehicleName,
          customerName: inspection.vehicle.customer?.name ?? '',
          companyName: fromName,
          message: message ?? '',
        }
      )

      await sendOrgMail(organizationId, {
        from,
        to: recipientEmail,
        subject: wording.subject,
        html: wrapEmail(
          `
            <h2>Vehicle Inspection Report</h2>
            ${wording.html}
            ${publicLink ? `<p style="margin-top: 24px; text-align: center;">${emailButton('View Inspection Online', publicLink)}</p>` : ''}
          `,
          {
            headerText: 'Inspection Complete',
            primaryColor: template.primaryColor,
            workshopName: fromName,
            workshopPhone: settings['workshop.phone'],
            previewText: `Inspection report for your ${vehicleName}.`,
          }
        ),
        attachments: [
          {
            filename: fileName,
            content: Buffer.from(pdfBuffer),
          },
        ],
      })

      return { sent: true, inspectionId, recipientEmail }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'email.sendInspection',
        entity: 'Inspection',
        entityId: result.inspectionId,
        details: { key: 'email_sendInspection', params: { recipient: result.recipientEmail } },
        metadata: { inspectionId: result.inspectionId, recipientEmail: result.recipientEmail },
      }),
    }
  )
}
