'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { logAudit } from '@/lib/audit'
import { DEFAULT_DOCUMENT_SECTIONS, type DocumentSectionConfig } from '../Lib/documentLayout'

/**
 * Lists document design templates for an organization.
 */
export async function listDocumentDesigns(
  documentType = 'invoice',
  params?: { take?: number; skip?: number }
) {
  return withAuth(async ({ organizationId }) => {
    return withTenant(organizationId, async (tx) => {
      const take = params?.take ? Math.min(params.take, 50) : 50
      const skip = params?.skip ?? 0
      return tx.documentDesign.findMany({
        where: { organizationId, documentType },
        take,
        skip,
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
      })
    })
  })
}

/**
 * Creates or updates a document design template.
 */
export async function saveDocumentDesign(data: {
  id?: string
  name: string
  documentType: string
  sections: DocumentSectionConfig[]
  showWarranty?: boolean
  showConditionMap?: boolean
  isDefault?: boolean
}) {
  return withAuth(async ({ organizationId, userId }) => {
    return withTenant(organizationId, async (tx) => {
      if (data.isDefault) {
        // Demote other defaults for this document type
        await tx.documentDesign.updateMany({
          where: { organizationId, documentType: data.documentType, isDefault: true },
          data: { isDefault: false },
        })
      }

      let design
      if (data.id) {
        design = await tx.documentDesign.update({
          where: { id: data.id, organizationId },
          data: {
            name: data.name,
            sections: data.sections as any,
            showWarranty: data.showWarranty ?? true,
            showConditionMap: data.showConditionMap ?? true,
            isDefault: data.isDefault ?? false,
          },
        })
      } else {
        design = await tx.documentDesign.create({
          data: {
            organizationId,
            name: data.name,
            documentType: data.documentType,
            sections: (data.sections || DEFAULT_DOCUMENT_SECTIONS) as any,
            showWarranty: data.showWarranty ?? true,
            showConditionMap: data.showConditionMap ?? true,
            isDefault: data.isDefault ?? false,
          },
        })
      }

      await logAudit(
        { userId, organizationId },
        {
          action: 'document_design.save',
          message: `Saved document design template ${design.name}`,
          metadata: { designId: design.id, name: design.name, isDefault: design.isDefault },
        }
      )

      revalidatePath('/settings/templates')
      return design
    })
  })
}

/**
 * Creates an immutable document snapshot attached to an invoice or quote.
 */
export async function snapshotDocumentDesign(
  documentId: string,
  documentType: string,
  designId?: string
) {
  return withAuth(async ({ organizationId }) => {
    return withTenant(organizationId, async (tx) => {
      let activeSections = DEFAULT_DOCUMENT_SECTIONS
      let designRef = null

      if (designId) {
        const found = await tx.documentDesign.findFirst({
          where: { id: designId, organizationId },
        })
        if (found) {
          activeSections = (found.sections as any) || DEFAULT_DOCUMENT_SECTIONS
          designRef = found.id
        }
      } else {
        const defaultDesign = await tx.documentDesign.findFirst({
          where: { organizationId, documentType, isDefault: true },
        })
        if (defaultDesign) {
          activeSections = (defaultDesign.sections as any) || DEFAULT_DOCUMENT_SECTIONS
          designRef = defaultDesign.id
        }
      }

      const snapshot = await tx.documentDesignSnapshot.create({
        data: {
          organizationId,
          documentId,
          documentType,
          designId: designRef,
          config: {
            sections: activeSections as any,
            snapshottedAt: new Date().toISOString(),
          } as any,
        },
      })

      return snapshot
    })
  })
}
