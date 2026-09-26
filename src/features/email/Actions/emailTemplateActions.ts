'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/lib/db'
import { wrapEmail } from '@/lib/email-layout'
import { AppError } from '@/lib/errors'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import {
  BODY_MAX,
  EMAIL_TEMPLATE_KEY_PREFIX,
  EMAIL_TEMPLATE_KINDS,
  EMAIL_TEMPLATES,
  emailTemplateKeys,
  renderEmailTemplate,
  resolveEmailTemplate,
  SUBJECT_MAX,
  sampleValues,
  validateEmailTemplate,
} from '../Lib/emailTemplates'

/**
 * Settings -> Email templates.
 *
 * The wording is stored per workshop as two app settings per kind; the send
 * paths read it back through loadEmailTemplate, so what is saved here is what
 * the next email says.
 */

const templateInput = z.object({
  kind: z.enum(EMAIL_TEMPLATE_KINDS),
  subject: z.string().max(SUBJECT_MAX),
  body: z.string().max(BODY_MAX),
})

const kindInput = z.object({ kind: z.enum(EMAIL_TEMPLATE_KINDS) })

/** Every template with its definition, current wording and whether it is custom. */
export async function getEmailTemplates() {
  return withAuth(
    async ({ organizationId }) => {
      const rows = await withTenant(organizationId, (tx) =>
        tx.appSetting.findMany({
          where: { organizationId, key: { startsWith: EMAIL_TEMPLATE_KEY_PREFIX } },
          select: { key: true, value: true },
        })
      )
      const stored = Object.fromEntries(rows.map((row) => [row.key, row.value]))
      return EMAIL_TEMPLATE_KINDS.map((kind) => ({
        ...EMAIL_TEMPLATES[kind],
        ...resolveEmailTemplate(kind, stored),
      }))
    },
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function saveEmailTemplate(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const { kind, subject, body } = templateInput.parse(input)
      const problem = validateEmailTemplate(kind, subject, body)
      if (problem) throw new AppError('VALIDATION_ERROR', problem)

      const keys = emailTemplateKeys(kind)
      await withTenant(organizationId, async (tx) => {
        for (const [key, value] of [
          [keys.subject, subject.trim()],
          [keys.body, body.replace(/\r\n/g, '\n').trim()],
        ] as const) {
          await tx.appSetting.upsert({
            where: { organizationId_key: { organizationId, key } },
            update: { value },
            create: { organizationId, userId, key, value },
          })
        }
      })
      revalidatePath('/settings/email-templates')
      return { kind }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'settings.updateEmailTemplate',
        entity: 'Setting',
        entityId: result.kind,
        message: `Updated the "${EMAIL_TEMPLATES[result.kind].label}" email template`,
      }),
    }
  )
}

/** Back to the built-in wording: the stored copy is removed. */
export async function resetEmailTemplate(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const { kind } = kindInput.parse(input)
      const keys = emailTemplateKeys(kind)
      await withTenant(organizationId, (tx) =>
        tx.appSetting.deleteMany({
          where: { organizationId, key: { in: [keys.subject, keys.body] } },
        })
      )
      revalidatePath('/settings/email-templates')
      return { kind }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'settings.resetEmailTemplate',
        entity: 'Setting',
        entityId: result.kind,
        message: `Restored the built-in "${EMAIL_TEMPLATES[result.kind].label}" email template`,
      }),
    }
  )
}

/**
 * The email as it would be sent, with sample values, in the workshop's own
 * frame. Rendered by the same function the send paths use, so the preview
 * cannot say something the real email does not.
 */
export async function previewEmailTemplate(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const { kind, subject, body } = templateInput.parse(input)
      const problem = validateEmailTemplate(kind, subject, body)
      const org = await db.organization.findUnique({
        where: { id: organizationId },
        select: { name: true },
      })
      const color = await withTenant(organizationId, (tx) =>
        tx.appSetting.findFirst({
          where: { organizationId, key: 'invoice.primaryColor' },
          select: { value: true },
        })
      )
      const values = { ...sampleValues(kind), companyName: org?.name || 'Your workshop' }
      const rendered = renderEmailTemplate({ subject, body }, values)
      return {
        problem,
        subject: rendered.subject,
        html: wrapEmail(rendered.html, {
          headerText: rendered.subject,
          primaryColor: color?.value || undefined,
          workshopName: values.companyName,
          previewText: rendered.subject,
        }),
      }
    },
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}
