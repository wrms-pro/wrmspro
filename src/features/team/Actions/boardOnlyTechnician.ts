'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { loadEmailTemplate } from '@/features/email/Lib/loadEmailTemplate'
import { renderEmailTemplate } from '@/features/email/Lib/emailTemplates'
import { appUrl } from '@/lib/app-url'
import { auditDetails } from '@/lib/audit'
import { demoGuard } from '@/lib/demo'
import { getOrgFromAddress, sendOrgMail } from '@/lib/email'
import { emailButton, wrapEmail } from '@/lib/email-layout'
import { FeatureGatedError, getFeatures } from '@/lib/features'
import { logger } from '@/lib/logger'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { sendOrgSms } from '@/lib/sms'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import { STANDARD_ROLE_PRESETS } from '../Lib/standardRoles'

const log = logger.child({ component: 'team-board-tech' })

const createBoardTechSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  phone: z.string().trim().max(32).optional().default(''),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Invalid colour')
    .optional()
    .default('#3b82f6'),
})

const giveAppAccessSchema = z.object({
  technicianId: z.string().min(1),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().max(32).optional(),
  sendSmsInvite: z.boolean().optional().default(false),
})

const deactivateBoardTechSchema = z.object({
  technicianId: z.string().min(1),
})

function describeEmailFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/not verified|sandbox/i.test(message)) {
    return 'The email service can currently only deliver to pre-approved addresses, so this invitation email was not sent.'
  }
  if (/not configured/i.test(message)) {
    return 'Email sending is not configured, so this invitation email was not sent.'
  }
  return 'The invitation email could not be sent.'
}

export interface StandaloneTechnicianSummary {
  id: string
  name: string
  phone: string | null
  color: string
  isActive: boolean
  pendingInviteEmail: string | null
}

/**
 * Lists active technicians on the Work Board who do not have a login account yet.
 */
export async function listStandaloneTechnicians() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const [techs, pendingInvites] = await Promise.all([
          tx.technician.findMany({
            where: { organizationId, userId: null, isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            take: 200,
            select: {
              id: true,
              name: true,
              phone: true,
              color: true,
              isActive: true,
            },
          }),
          tx.teamInvitation.findMany({
            where: {
              organizationId,
              status: 'pending',
              technicianId: { not: null },
              expiresAt: { gt: new Date() },
            },
            take: 200,
            select: { technicianId: true, email: true },
          }),
        ])

        const inviteByTech = new Map<string, string>()
        for (const inv of pendingInvites) {
          if (inv.technicianId) inviteByTech.set(inv.technicianId, inv.email)
        }

        return techs.map((t) => ({
          ...t,
          pendingInviteEmail: inviteByTech.get(t.id) ?? null,
        }))
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

/**
 * Adds a technician who only exists on the Work Board (no user account or plan seat).
 */
export async function createBoardOnlyTechnician(input: unknown) {
  return withAuth(
    async ({ organizationId, role, isSuperAdmin }) => {
      demoGuard()
      if (!isSuperAdmin && role !== 'owner' && role !== 'admin') {
        throw new Error('Only owners and admins can add board technicians')
      }
      const data = createBoardTechSchema.parse(input)

      const created = await withTenant(organizationId, async (tx) => {
        const maxSort = await tx.technician.aggregate({
          where: { organizationId },
          _max: { sortOrder: true },
        })
        return tx.technician.create({
          data: {
            organizationId,
            name: data.name,
            phone: data.phone ? data.phone : null,
            color: data.color,
            sortOrder: (maxSort._max.sortOrder ?? 0) + 1,
            userId: null,
            isActive: true,
          },
          select: { id: true, name: true, phone: true, color: true },
        })
      })

      revalidatePath('/settings/team')
      revalidatePath('/workboard')
      return created
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'team.addBoardTechnician',
        entity: 'Technician',
        entityId: result.id,
        details: auditDetails('team_addBoardTechnician', { name: result.name }),
        metadata: { name: result.name, hasPhone: Boolean(result.phone) },
      }),
    }
  )
}

/**
 * Upgrades an on-board-only technician with a WRMS Pro app invite (Email + optional SMS)
 * linked to their Technician record and standard Technician custom role, respecting plan seat limits.
 */
export async function giveBoardTechnicianAppAccess(input: unknown) {
  return withAuth(
    async ({ userId, organizationId, role, isSuperAdmin }) => {
      demoGuard()
      if (!isSuperAdmin && role !== 'owner' && role !== 'admin') {
        throw new Error('Only owners and admins can invite team members')
      }

      const data = giveAppAccessSchema.parse(input)
      const normalizedEmail = data.email.toLowerCase()

      const [features, counts] = await Promise.all([
        getFeatures(organizationId),
        withTenant(organizationId, async (tx) => {
          const [memberCount, pendingCount] = await Promise.all([
            tx.organizationMember.count({ where: { organizationId } }),
            tx.teamInvitation.count({
              where: { organizationId, status: 'pending', expiresAt: { gt: new Date() } },
            }),
          ])
          return { memberCount, pendingCount }
        }),
      ])

      if (counts.memberCount + counts.pendingCount >= features.maxUsers) {
        throw new FeatureGatedError(
          'maxUsers',
          'Team member limit reached. Upgrade your plan to add more members.'
        )
      }

      const token = randomUUID()
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

      const prepared = await withTenant(organizationId, async (tx) => {
        const org = await tx.organization.findUnique({
          where: { id: organizationId },
          select: { name: true },
        })
        if (!org) throw new Error('Organization not found')

        const tech = await tx.technician.findFirst({
          where: { id: data.technicianId, organizationId, isActive: true },
          select: { id: true, name: true, phone: true, userId: true },
        })
        if (!tech) throw new Error('Technician not found')
        if (tech.userId) {
          throw new Error('This technician already has a WRMS Pro account')
        }

        const nextPhone = data.phone?.trim() ? data.phone.trim() : tech.phone
        if (data.phone !== undefined && nextPhone !== tech.phone) {
          await tx.technician.update({
            where: { id: tech.id },
            data: { phone: nextPhone ?? null },
          })
        }

        const existingInvite = await tx.teamInvitation.findFirst({
          where: { email: normalizedEmail, organizationId, status: 'pending' },
          select: { id: true },
        })
        if (existingInvite) {
          throw new Error('An invitation has already been sent to this email')
        }

        await tx.teamInvitation.deleteMany({
          where: {
            email: normalizedEmail,
            organizationId,
            status: { not: 'pending' },
          },
        })

        // Reuse or auto-create the standard Technician role so the mechanic never lands unassigned.
        let techRole = await tx.role.findFirst({
          where: { organizationId, name: 'Technician' },
          select: { id: true, name: true },
        })
        if (!techRole) {
          const preset = STANDARD_ROLE_PRESETS.find((p) => p.name === 'Technician')
          techRole = await tx.role.create({
            data: {
              organizationId,
              name: preset?.name ?? 'Technician',
              isAdmin: false,
              permissions: {
                create: (preset?.permissions ?? []).map((p) => ({
                  action: p.action,
                  subject: p.subject,
                })),
              },
            },
            select: { id: true, name: true },
          })
        }

        const invitation = await tx.teamInvitation.create({
          data: {
            email: normalizedEmail,
            role: 'member',
            roleId: techRole.id,
            technicianId: tech.id,
            token,
            expiresAt,
            organizationId,
            invitedById: userId,
          },
          select: { id: true },
        })

        return {
          invitationId: invitation.id,
          orgName: org.name,
          techId: tech.id,
          techName: tech.name,
          phone: nextPhone ?? null,
          roleName: techRole.name,
        }
      })

      const signupUrl = appUrl(`/auth/sign-up?invite=${token}`)
      const from = await getOrgFromAddress(organizationId)

      let emailError: string | null = null
      try {
        const wording = renderEmailTemplate(
          await loadEmailTemplate(organizationId, 'teamInvitation'),
          {
            companyName: prepared.orgName,
            role: prepared.roleName,
            link: signupUrl,
          }
        )
        await sendOrgMail(organizationId, {
          from,
          to: normalizedEmail,
          subject: wording.subject,
          html: wrapEmail(
            `
              <h2>WRMS Pro Technician App Invitation</h2>
              ${wording.html}
              <div style="text-align: center;">
                ${emailButton('Open WRMS Pro Invite', signupUrl)}
              </div>
              <p style="color: #6b7280; font-size: 14px;">This invitation expires in 7 days.</p>
              <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
              <p style="color: #6b7280; font-size: 12px;">
                If the button does not open, copy this URL:<br/>
                <a href="${signupUrl}" style="color: #6b7280;">${signupUrl}</a>
              </p>
            `,
            {
              headerText: 'You have a WRMS Pro app invite',
              workshopName: prepared.orgName,
              previewText: `${prepared.orgName} invited ${prepared.techName} to join WRMS Pro as a ${prepared.roleName}.`,
              hideFooter: true,
            }
          ),
        })
      } catch (error) {
        emailError = describeEmailFailure(error)
        log.warn('board technician email invite failed; link retained for manual sharing', {
          invitationId: prepared.invitationId,
          reason: error instanceof Error ? error.message : String(error),
        })
      }

      let smsSent = false
      let smsError: string | null = null
      if (data.sendSmsInvite && prepared.phone) {
        try {
          await sendOrgSms(organizationId, {
            to: prepared.phone,
            body: `Hi ${prepared.techName}, ${prepared.orgName} invited you to the WRMS Pro app. Join here: ${signupUrl}`,
          })
          smsSent = true
        } catch (error) {
          smsError = error instanceof Error ? error.message : 'SMS sending failed'
          log.warn('board technician SMS invite failed', {
            invitationId: prepared.invitationId,
            reason: smsError,
          })
        }
      }

      revalidatePath('/settings/team')
      return {
        invited: true,
        pending: true,
        technicianId: prepared.techId,
        name: prepared.techName,
        email: normalizedEmail,
        emailSent: emailError === null,
        emailError,
        smsSent,
        smsError,
        inviteUrl: emailError !== null || (!smsSent && data.sendSmsInvite) ? signupUrl : undefined,
      }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'team.giveBoardTechnicianApp',
        entity: 'TeamInvitation',
        details: auditDetails('team_giveBoardTechnicianApp', {
          name: result.name,
          email: result.email,
        }),
        metadata: {
          technicianId: result.technicianId,
          email: result.email,
          smsSent: result.smsSent,
        },
      }),
    }
  )
}

/**
 * Removes an on-board-only technician from active Work Board assignment.
 */
export async function deactivateBoardOnlyTechnician(input: unknown) {
  return withAuth(
    async ({ organizationId, role, isSuperAdmin }) => {
      demoGuard()
      if (!isSuperAdmin && role !== 'owner' && role !== 'admin') {
        throw new Error('Only owners and admins can remove board technicians')
      }
      const data = deactivateBoardTechSchema.parse(input)

      const tech = await withTenant(organizationId, async (tx) => {
        const found = await tx.technician.findFirst({
          where: { id: data.technicianId, organizationId, userId: null },
          select: { id: true, name: true },
        })
        if (!found) throw new Error('Board-only technician not found')

        await tx.technician.update({
          where: { id: found.id },
          data: { isActive: false },
        })
        return found
      })

      revalidatePath('/settings/team')
      revalidatePath('/workboard')
      return tech
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'team.removeBoardTechnician',
        entity: 'Technician',
        entityId: result.id,
        details: auditDetails('team_removeBoardTechnician', { name: result.name }),
        metadata: { name: result.name },
      }),
    }
  )
}
