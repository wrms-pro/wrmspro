'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { logAudit } from '@/lib/audit'
import { demoGuard } from '@/lib/demo'
import { revalidatePath } from 'next/cache'

const VALID_SIGNATURE_PREFIX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/
const MAX_SIGNATURE_DATA_LENGTH = 700_000

function validateSignatureDataUri(signatureData: string): string {
  const trimmed = signatureData.trim()
  if (!trimmed) {
    throw new Error('Signature image cannot be empty')
  }
  if (trimmed.length > MAX_SIGNATURE_DATA_LENGTH) {
    throw new Error('Signature image is too large. Please upload an image under 500 KB.')
  }
  if (!VALID_SIGNATURE_PREFIX.test(trimmed)) {
    throw new Error('Signature must be a PNG, JPEG, or WebP image')
  }
  return trimmed
}

/**
 * Saves or updates a member's signature image or digital touch signature.
 */
export async function saveMemberSignature(signatureData: string) {
  return withAuth(async ({ organizationId, userId }) => {
    demoGuard()
    const cleanData = validateSignatureDataUri(signatureData)

    return withTenant(organizationId, async (tx) => {
      const sig = await tx.memberSignature.upsert({
        where: {
          organizationId_memberId: { organizationId, memberId: userId },
        },
        update: { signatureData: cleanData },
        create: {
          organizationId,
          memberId: userId,
          signatureData: cleanData,
        },
      })

      await logAudit(
        { userId, organizationId },
        {
          action: 'signature.save',
          message: `Saved digital signature for member ${userId}`,
          metadata: { memberId: userId },
        }
      )

      revalidatePath('/settings/account')
      revalidatePath('/settings/team')
      return { success: true, id: sig.id, signatureData: cleanData }
    })
  })
}

/**
 * Retrieves the current member's signature.
 */
export async function getMemberSignature(memberId?: string) {
  return withAuth(
    async ({ organizationId, userId }) => {
      return withTenant(organizationId, async (tx) => {
        const targetId = memberId || userId
        return tx.memberSignature.findUnique({
          where: {
            organizationId_memberId: { organizationId, memberId: targetId },
          },
        })
      })
    },
    { skipSubscriptionCheck: true, readOnly: true }
  )
}

/**
 * Deletes the member's signature.
 */
export async function deleteMemberSignature() {
  return withAuth(async ({ organizationId, userId }) => {
    demoGuard()
    return withTenant(organizationId, async (tx) => {
      await tx.memberSignature.deleteMany({
        where: { organizationId, memberId: userId },
      })

      await logAudit(
        { userId, organizationId },
        {
          action: 'signature.delete',
          message: `Deleted digital signature for member ${userId}`,
          metadata: { memberId: userId },
        }
      )

      revalidatePath('/settings/account')
      revalidatePath('/settings/team')
      return { success: true }
    })
  })
}
