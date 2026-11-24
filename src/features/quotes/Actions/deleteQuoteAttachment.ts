'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { logger } from '@/lib/logger'
import { deleteStoredFile } from '@/lib/storage'

const log = logger.child({ component: 'quotes' })

export async function deleteQuoteAttachment(attachmentId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const attachment = await tx.quoteAttachment.findFirst({
          where: {
            id: attachmentId,
            quote: { organizationId },
          },
          include: {
            quote: { select: { id: true } },
          },
        })
        if (!attachment) throw new Error('Attachment not found')

        try {
          await deleteStoredFile(attachment.fileUrl)
        } catch (err) {
          log.warn('Could not delete quote attachment file', { file: attachment.fileUrl, err })
        }

        await tx.quoteAttachment.delete({ where: { id: attachmentId } })

        revalidatePath(`/quotes/${attachment.quote.id}`)
        return { deleted: true }
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.QUOTES,
        },
      ],
    }
  )
}
