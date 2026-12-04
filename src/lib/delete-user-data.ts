import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { rm } from 'fs/promises'
import path from 'path'
import { getStripeClient } from '@/lib/stripe-config'
import { isDemoContext } from '@/lib/api-demo-guard'
import { deleteStoredFile } from '@/lib/storage'

/**
 * Delete an organization completely: cancels its Stripe subscription, deletes
 * the org row (cascading all data), and removes its upload files from disk.
 * The single implementation behind admin deletion, account deletion and the
 * owner's "delete workshop" — org deletion has ordering constraints (see the
 * inspections note below), so new deletion paths must call this rather than
 * `db.organization.delete` directly.
 *
 * Pass `userId` when the caller is removing that user entirely, so their
 * membership row (which does not cascade from user deletion) goes too.
 */
export async function deleteOrganizationWithData(organizationId: string, userId?: string) {
  // Collect file paths to clean up from disk
  const fileUrls: string[] = []

  // Three phases, because a delete is the worst place to get this wrong.
  //
  // Reads first, in one transaction. Then Stripe, outside any transaction --
  // cancelling a subscription is an HTTP call to them, and holding a Postgres
  // connection across it lets their latency decide how long we hold ours.
  // Then the deletes, in their own transaction.
  const attachments = await withTenant(organizationId, (tx) =>
    tx.serviceAttachment.findMany({
      where: { serviceRecord: { organizationId } },
      select: { fileUrl: true },
    })
  )
  for (const att of attachments) {
    fileUrls.push(att.fileUrl)
  }

  const inventoryParts = await withTenant(organizationId, (tx) =>
    tx.inventoryPart.findMany({
      where: { organizationId },
      select: { imageUrl: true },
    })
  )
  for (const part of inventoryParts) {
    if (part.imageUrl) fileUrls.push(part.imageUrl)
  }

  const vehicles = await withTenant(organizationId, (tx) =>
    tx.vehicle.findMany({
      where: { organizationId },
      select: { imageUrl: true },
    })
  )
  for (const v of vehicles) {
    if (v.imageUrl) fileUrls.push(v.imageUrl)
  }

  // Cancel Stripe subscription before deleting org data
  const subscription = await withTenant(organizationId, (tx) =>
    tx.subscription.findUnique({
      where: { organizationId },
      select: { stripeSubscriptionId: true },
    })
  )

  if (subscription?.stripeSubscriptionId && !(await isDemoContext(organizationId))) {
    try {
      const stripe = await getStripeClient()
      await stripe.subscriptions.cancel(subscription.stripeSubscriptionId)
    } catch {
      // Subscription may already be canceled on Stripe's side, or Stripe not configured
    }
  }

  // Delete the caller's membership first (not auto-cascaded from user deletion)
  if (userId) {
    await withTenant(organizationId, (tx) =>
      tx.organizationMember.deleteMany({
        where: { userId, organizationId },
      })
    )
  }

  // Delete the organization — cascades all org data (vehicles, customers,
  // quotes, inventory, custom fields, settings, roles, invitations,
  // subscription). Inspections must go first: their templateId FK is
  // ON DELETE RESTRICT, which blocks the cascade from resolving templates
  // and inspections in one statement.
  // Sequential rather than a batch: a transaction client has no $transaction,
  // and the order is the point -- the comment above is the reason there are two
  // statements at all.
  await withTenant(organizationId, async (tx) => {
    await tx.inspection.deleteMany({ where: { organizationId } })
    await tx.organization.delete({ where: { id: organizationId } })
  })

  // Through the driver. A direct unlink keeps reporting success under an S3
  // driver while deleting nothing, and this is the erasure path -- the one
  // place where a delete that silently did not happen is a compliance problem
  // rather than an untidy bucket.
  for (const fileUrl of fileUrls) {
    try {
      await deleteStoredFile(fileUrl)
    } catch {
      // File may already be missing
    }
  }

  // Try to remove the org upload directory
  try {
    const orgUploadDir = path.join(process.cwd(), 'data', 'uploads', organizationId)
    await rm(orgUploadDir, { recursive: true, force: true })
  } catch {
    // Directory may not exist
  }
}

/**
 * Reassign org data from one user to another member, then remove membership.
 */
async function reassignOrgData(organizationId: string, userId: string) {
  const otherMember = await db.organizationMember.findFirst({
    where: { organizationId, NOT: { userId } },
    select: { userId: true },
  })

  if (otherMember) {
    const newOwnerId = otherMember.userId

    // Sequential inside one tenant transaction. The atomicity the batch gave
    // is the point -- a half-reassigned workshop leaves rows owned by a user
    // who is about to stop existing -- and a transaction client has no
    // $transaction to nest. Six statements differing only in the model, so
    // they go through one call.
    await withTenant(organizationId, async (tx) => {
      const reassign = { where: { userId, organizationId }, data: { userId: newOwnerId } }
      await tx.vehicle.updateMany(reassign)
      await tx.customer.updateMany(reassign)
      await tx.quote.updateMany(reassign)
      await tx.inventoryPart.updateMany(reassign)
      await tx.customFieldDefinition.updateMany(reassign)
      await tx.appSetting.updateMany(reassign)
    })
  }

  await db.organizationMember.deleteMany({
    where: { userId, organizationId },
  })
}

/**
 * Handle all organization cleanup for a user being deleted.
 * For each org the user belongs to:
 *  - If last member: delete the entire org and its data
 *  - If not last member: reassign data to another member
 */
export type OrganizationCleanup = {
  /** Organisations destroyed because this user was the last member. */
  deleted: string[]
  /** Organisations that survive, with this user's data handed to someone else. */
  reassigned: string[]
}

export async function deleteUserOrganizations(userId: string): Promise<OrganizationCleanup> {
  const memberships = await db.organizationMember.findMany({
    where: { userId },
    select: { organizationId: true },
  })

  // Returned rather than discarded: deleting an account can destroy an entire
  // organisation, and "which ones" is the only part of that worth keeping once
  // the rows are gone.
  const cleanup: OrganizationCleanup = { deleted: [], reassigned: [] }

  for (const { organizationId } of memberships) {
    const memberCount = await db.organizationMember.count({
      where: { organizationId },
    })

    if (memberCount <= 1) {
      await deleteOrganizationWithData(organizationId, userId)
      cleanup.deleted.push(organizationId)
    } else {
      await reassignOrgData(organizationId, userId)
      cleanup.reassigned.push(organizationId)
    }
  }

  return cleanup
}
