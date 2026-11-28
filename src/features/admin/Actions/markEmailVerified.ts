'use server'

import { revalidatePath } from 'next/cache'
import { withSuperAdmin } from '@/lib/with-super-admin'
import { db } from '@/lib/db'
import { markEmailVerifiedSchema } from '../Schema/adminSchema'

/**
 * Mark a user's email address as verified, by hand.
 *
 * For when the verification email cannot reach them -- in particular while
 * the platform's email provider only delivers to pre-approved addresses (SES
 * sandbox), which leaves every new account unable to sign in. A platform
 * administrator confirms the person some other way and unblocks them here.
 * Audited, like every other change to another person's account.
 */
export async function markEmailVerified(input: { userId: string }) {
  return withSuperAdmin(
    async () => {
      const { userId } = markEmailVerifiedSchema.parse(input)

      const user = await db.user.update({
        where: { id: userId },
        data: { emailVerified: true },
        select: { id: true, email: true },
      })

      revalidatePath(`/admin/users/${userId}`)
      return user
    },
    {
      audit: ({ result }) => ({
        action: 'admin.user.markEmailVerified',
        entity: 'User',
        entityId: result.id,
        message: `Marked ${result.email} as verified`,
        metadata: { userId: result.id },
      }),
    }
  )
}
