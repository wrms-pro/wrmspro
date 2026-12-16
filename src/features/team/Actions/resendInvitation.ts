'use server'

/**
 * Ported from TorqVoice (Elastic License 2.0, Copyright Origo One / TorqVoice contributors)
 * and adapted for WRMS Pro email templates, `withTenant`, and Australian app URLs.
 * See docs/legal/third-party-software.md.
 */

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { renderEmailTemplate } from '@/features/email/Lib/emailTemplates'
import { loadEmailTemplate } from '@/features/email/Lib/loadEmailTemplate'
import { appUrl } from '@/lib/app-url'
import { db } from '@/lib/db'
import { demoGuard } from '@/lib/demo'
import { getOrgFromAddress, sendOrgMail } from '@/lib/email'
import { emailButton, wrapEmail } from '@/lib/email-layout'
import { logger } from '@/lib/logger'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'

const log = logger.child({ component: 'team-invite' })

const resendInvitationSchema = z.object({ invitationId: z.string().min(1).max(64) })

function describeResendFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/not verified|sandbox/i.test(message)) {
    return 'The email service can currently only deliver to pre-approved addresses, so this invitation email was not sent.'
  }
  if (/not configured/i.test(message)) {
    return 'Email sending is not configured, so this invitation email was not sent.'
  }
  return 'The invitation email could not be sent.'
}

/**
 * Rotates a pending invitation's token, extends its 7-day expiry, and sends a
 * fresh invitation email (returning the shareable sign-up link if email sending
 * is unavailable).
 */
export async function resendInvitation(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      demoGuard()
      const data = resendInvitationSchema.parse(input)

      const membership = await db.organizationMember.findFirst({
        where: { userId, organizationId },
        select: { role: true },
      })
      if (!membership || membership.role === 'member') {
        throw new Error('Only owners and admins can resend invitations')
      }

      const invitation = await withTenant(organizationId, (tx) =>
        tx.teamInvitation.findFirst({
          where: { id: data.invitationId, organizationId, status: 'pending' },
          include: {
            organization: { select: { name: true } },
            customRole: { select: { name: true } },
          },
        })
      )
      if (!invitation) throw new Error('Invitation not found')

      const token = randomUUID()
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

      await withTenant(organizationId, (tx) =>
        tx.teamInvitation.update({
          where: { id: invitation.id },
          data: { token, expiresAt },
        })
      )

      const from = await getOrgFromAddress(organizationId)
      const signupUrl = appUrl(`/auth/sign-up?invite=${token}`)
      const roleLabel = invitation.customRole?.name || invitation.role

      let emailError: string | null = null
      try {
        const wording = renderEmailTemplate(
          await loadEmailTemplate(organizationId, 'teamInvitation'),
          { companyName: invitation.organization.name, role: roleLabel, link: signupUrl }
        )
        await sendOrgMail(organizationId, {
          from,
          to: invitation.email,
          subject: wording.subject,
          html: wrapEmail(
            `
              <h2>Team Invitation</h2>
              ${wording.html}
              <div style="text-align: center;">
                ${emailButton('Accept Invitation', signupUrl)}
              </div>
              <p style="color: #6b7280; font-size: 14px;">This invitation expires in 7 days.</p>
              <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
              <p style="color: #6b7280; font-size: 12px;">
                If the button doesn't work, copy and paste this URL into your browser:<br/>
                <a href="${signupUrl}" style="color: #6b7280;">${signupUrl}</a>
              </p>
            `,
            {
              headerText: 'You have a new invite',
              workshopName: invitation.organization.name,
              previewText: `You've been invited to join ${invitation.organization.name} as a ${roleLabel}.`,
              hideFooter: true,
            }
          ),
        })
      } catch (error) {
        emailError = describeResendFailure(error)
        log.warn('resend invitation email failed; fresh link retained', {
          invitationId: invitation.id,
          reason: error instanceof Error ? error.message : String(error),
        })
      }

      revalidatePath('/settings/team')
      return {
        resent: true,
        invitationId: invitation.id,
        email: invitation.email,
        emailSent: emailError === null,
        emailError,
        inviteUrl: emailError === null ? undefined : signupUrl,
      }
    },
    {
      actionName: 'resendInvitation',
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'team.resendInvitation',
        entity: 'TeamInvitation',
        entityId: result.invitationId,
        details: { key: 'team_resendInvitation', params: { email: result.email } },
        metadata: { email: result.email },
      }),
    }
  )
}
