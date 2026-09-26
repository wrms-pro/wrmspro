import 'server-only'

import { withTenant } from '@/lib/tenant-db'
import { type EmailTemplateKind, emailTemplateKeys, resolveEmailTemplate } from './emailTemplates'

/**
 * The wording a workshop will send for one kind of email: its saved template,
 * or the built-in one. Read at send time, so a saved edit applies to the next
 * email without a restart or a cache to clear.
 */
export async function loadEmailTemplate(organizationId: string, kind: EmailTemplateKind) {
  const keys = emailTemplateKeys(kind)
  const rows = await withTenant(organizationId, (tx) =>
    tx.appSetting.findMany({
      where: { organizationId, key: { in: [keys.subject, keys.body] } },
      select: { key: true, value: true },
    })
  )
  return resolveEmailTemplate(kind, Object.fromEntries(rows.map((row) => [row.key, row.value])))
}
