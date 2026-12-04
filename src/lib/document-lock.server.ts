import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import type { Prisma } from '@prisma/client'
import { DocumentLockedError, isDocumentLocked } from './document-lock'
import { effectiveTotal, sumPayments } from '@/features/invoices/Lib/invoiceAmounts'

type DbClient = Prisma.TransactionClient | typeof db

/**
 * Throws DocumentLockedError if the invoice/service record is locked.
 */
export async function assertInvoiceEditable(
  serviceRecordId: string,
  organizationId: string,
  client?: DbClient
): Promise<void> {
  const run = async (tx: DbClient) => {
    const rec = await tx.serviceRecord.findFirst({
      where: { id: serviceRecordId, organizationId },
      select: { id: true, lockedAt: true, invoiceNumber: true },
    })
    if (rec && isDocumentLocked(rec)) {
      throw new DocumentLockedError(
        rec.invoiceNumber ? `Invoice ${rec.invoiceNumber}` : 'Invoice',
        'This invoice is paid in full and locked. Unlock it as an owner or admin to make financial changes.'
      )
    }
  }

  if (client) {
    await run(client)
  } else {
    await withTenant(organizationId, run)
  }
}

/**
 * Throws DocumentLockedError if the quote is locked.
 */
export async function assertQuoteEditable(
  quoteId: string,
  organizationId: string,
  client?: DbClient
): Promise<void> {
  const run = async (tx: DbClient) => {
    const quote = await tx.quote.findFirst({
      where: { id: quoteId, organizationId },
      select: { id: true, lockedAt: true, quoteNumber: true },
    })
    if (quote && isDocumentLocked(quote)) {
      throw new DocumentLockedError(
        quote.quoteNumber ? `Quote ${quote.quoteNumber}` : 'Quote',
        'This quote has been accepted and locked. Unlock it as an owner or admin to make financial changes.'
      )
    }
  }

  if (client) {
    await run(client)
  } else {
    await withTenant(organizationId, run)
  }
}

/**
 * Captures the current document design, workshop details, and author signature into
 * an immutable snapshot when the invoice is locked/issued.
 */
export async function captureInvoiceSnapshot(
  tx: Prisma.TransactionClient,
  serviceRecordId: string,
  organizationId: string,
  userId?: string | null
) {
  const [record, org, appSettings, defaultDesign, memberSig] = await Promise.all([
    tx.serviceRecord.findFirst({
      where: { id: serviceRecordId, organizationId },
      select: {
        id: true,
        designId: true,
        issuedAt: true,
        issuedDesignSnapshotId: true,
        issuedData: true,
      },
    }),
    tx.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    }),
    tx.appSetting.findMany({
      where: {
        organizationId,
        key: {
          in: [
            'workshop.address',
            'workshop.phone',
            'workshop.email',
            'workshop.slogan',
            'workshop.logo',
            'workshop.orgNumberLabel',
            'invoice.orgNumber',
            'invoice.bankAccount',
            'invoice.paymentTerms',
            'invoice.footerNote',
            'invoice.primaryColor',
            'invoice.fontFamily',
            'invoice.showLogo',
            'invoice.showCompanyName',
            'invoice.headerStyle',
            'invoice.layoutConfig',
          ],
        },
      },
    }),
    tx.documentDesign.findFirst({
      where: { organizationId, documentType: 'invoice', isDefault: true },
      orderBy: { updatedAt: 'desc' },
    }),
    userId
      ? tx.memberSignature.findUnique({
          where: { organizationId_memberId: { organizationId, memberId: userId } },
          select: { signatureData: true },
        })
      : Promise.resolve(null),
  ])

  if (!record) return null

  const settingsMap: Record<string, string> = {}
  for (const row of appSettings) settingsMap[row.key] = row.value

  const activeDesign = record.designId
    ? await tx.documentDesign.findFirst({
        where: { id: record.designId, organizationId },
      })
    : defaultDesign

  let snapshotId = record.issuedDesignSnapshotId
  if (!snapshotId) {
    const designConfig = activeDesign
      ? {
          name: activeDesign.name,
          sections: activeDesign.sections,
          showWarranty: activeDesign.showWarranty,
          showConditionMap: activeDesign.showConditionMap,
          customCss: activeDesign.customCss,
        }
      : {
          layoutConfig: settingsMap['invoice.layoutConfig'] ?? null,
          primaryColor: settingsMap['invoice.primaryColor'] || '#d97706',
          fontFamily: settingsMap['invoice.fontFamily'] || 'Helvetica',
          showLogo: settingsMap['invoice.showLogo'] !== 'false',
          showCompanyName: settingsMap['invoice.showCompanyName'] !== 'false',
          headerStyle: settingsMap['invoice.headerStyle'] || 'standard',
        }

    const snap = await tx.documentDesignSnapshot.create({
      data: {
        organizationId,
        designId: activeDesign?.id ?? null,
        documentId: record.id,
        documentType: 'invoice',
        config: designConfig as Prisma.InputJsonValue,
      },
    })
    snapshotId = snap.id
  }

  const existingData =
    record.issuedData && typeof record.issuedData === 'object' && !Array.isArray(record.issuedData)
      ? (record.issuedData as Record<string, unknown>)
      : {}

  const issuedData = {
    ...existingData,
    workshopName: org?.name || '',
    workshopAddress: settingsMap['workshop.address'] || '',
    workshopPhone: settingsMap['workshop.phone'] || '',
    workshopEmail: settingsMap['workshop.email'] || '',
    workshopSlogan: settingsMap['workshop.slogan'] || '',
    footerNote: settingsMap['invoice.footerNote'] || '',
    paymentTerms: settingsMap['invoice.paymentTerms'] || '',
    bankAccount: settingsMap['invoice.bankAccount'] || '',
    orgNumber: settingsMap['invoice.orgNumber'] || '',
    orgNumberLabel: settingsMap['workshop.orgNumberLabel'] || '',
    signatureData: memberSig?.signatureData ?? existingData.signatureData ?? null,
    capturedAt: existingData.capturedAt ?? new Date().toISOString(),
  }

  await tx.serviceRecord.update({
    where: { id: record.id },
    data: {
      issuedAt: record.issuedAt ?? new Date(),
      issuedDesignSnapshotId: snapshotId,
      issuedData: issuedData as Prisma.InputJsonValue,
    },
  })

  return snapshotId
}

/**
 * Checks whether an invoice is paid in full (or marked manuallyPaid) and, if
 * `invoice.lockOnPaid` is enabled (defaults to 'true'), locks it and snapshots its layout.
 */
export async function lockInvoiceIfPaidInFull(
  tx: Prisma.TransactionClient,
  serviceRecordId: string,
  organizationId: string,
  userId?: string | null
): Promise<boolean> {
  const lockSetting =
    typeof tx.appSetting?.findUnique === 'function'
      ? await tx.appSetting.findUnique({
          where: { organizationId_key: { organizationId, key: 'invoice.lockOnPaid' } },
        })
      : null
  // Opt-out default or explicit enabled check: if 'false', auto-lock is turned off.
  if (lockSetting?.value === 'false') return false

  const rec = await tx.serviceRecord.findFirst({
    where: { id: serviceRecordId, organizationId },
    select: {
      id: true,
      totalAmount: true,
      cost: true,
      manuallyPaid: true,
      lockedAt: true,
      payments: { select: { amount: true } },
    },
  })
  if (!rec || rec.lockedAt) return Boolean(rec?.lockedAt)

  const total = effectiveTotal(rec).round(2)
  const paid = sumPayments(rec.payments)
  const isPaid = Boolean(rec.manuallyPaid) || (total.isPositive() && !paid.lessThan(total))
  if (!isPaid) return false

  await captureInvoiceSnapshot(tx, serviceRecordId, organizationId, userId)
  await tx.serviceRecord.update({
    where: { id: serviceRecordId },
    data: {
      lockedAt: new Date(),
      lockedById: userId ?? null,
    },
  })
  return true
}

/**
 * Locks a quote when accepted or converted to a work order if `quote.lockOnAccepted`
 * is not explicitly disabled.
 */
export async function lockQuoteIfAccepted(
  tx: Prisma.TransactionClient,
  quoteId: string,
  organizationId: string,
  userId?: string | null
): Promise<boolean> {
  const lockSetting =
    typeof tx.appSetting?.findUnique === 'function'
      ? await tx.appSetting.findUnique({
          where: { organizationId_key: { organizationId, key: 'quote.lockOnAccepted' } },
        })
      : null
  if (lockSetting?.value === 'false') return false

  const quote = await tx.quote.findFirst({
    where: { id: quoteId, organizationId },
    select: { id: true, status: true, convertedToId: true, lockedAt: true },
  })
  if (!quote || quote.lockedAt) return Boolean(quote?.lockedAt)

  if (quote.status !== 'accepted' && !quote.convertedToId) return false

  await tx.quote.update({
    where: { id: quoteId },
    data: {
      lockedAt: new Date(),
      lockedById: userId ?? null,
    },
  })
  return true
}
