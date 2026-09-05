import { ORG_SMS_KEYS } from '@/features/sms/Schema/smsSettingsSchema'
import { secretsMatch } from '@/lib/constant-time'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'
import { withTenant } from '@/lib/tenant-db'

const log = logger.child({ component: 'sms/inbound' })

/**
 * Which workshop an inbound SMS webhook belongs to.
 *
 * ## Why this exists at all
 *
 * Twilio, Telnyx and Vonage each POST to a URL the workshop pasted into their
 * console, and each handler had its own copy of the same lookup: find the
 * `app_settings` row whose value is the presented secret, and take its
 * organisation. Three copies of one rule, which is how the three drifted apart
 * everywhere else in this codebase.
 *
 * ## The tenancy problem, and the two URL shapes
 *
 * That lookup asks "which workshop owns this secret?" — a question that reads
 * a row in order to learn whose it is. `app_settings` is policied, so under
 * row-level security a lookup with no tenant declared matches nothing, the
 * handler answers 403 "Invalid org_secret", and **every inbound SMS in the
 * product is rejected**. Not an error anyone sees: the provider records a
 * rejected webhook and the workshop notices its customers' replies stopped.
 *
 * The fix is to put the organisation in the URL beside the secret, so there is
 * a tenant to declare before the lookup rather than after it:
 *
 *     /api/webhooks/sms/twilio?org=<organizationId>&org_secret=<secret>
 *
 * The organisation id is not a credential and never was — it appears in
 * ordinary application URLs throughout the product. The secret is the
 * credential, and it is still checked; `org` only says which row to check it
 * against. A caller who supplies someone else's `org` fails the comparison.
 *
 * ## Why the old shape still works
 *
 * Every workshop that already configured SMS pasted a URL with no `org`, and
 * they are not going to re-paste it because we changed our minds. So the
 * secret-only form is still accepted — it just cannot survive the switch to an
 * unprivileged database role, and it logs a warning saying so. That warning is
 * the migration: it names the organisation, and the settings page now generates
 * the new URL, so the fix is one copy-paste per workshop and there is a list of
 * who still needs it.
 *
 * @returns the organisation id, or null if the secret matches no workshop.
 */
export async function resolveInboundOrganization(url: URL): Promise<string | null> {
  const orgSecret = url.searchParams.get('org_secret')
  if (!orgSecret) return null

  const organizationId = url.searchParams.get('org')

  if (organizationId) {
    // The scoped path. A tenant is declared before anything is read, so this
    // keeps working when the policies come on.
    const setting = await withTenant(organizationId, (tx) =>
      tx.appSetting.findFirst({
        where: { organizationId, key: ORG_SMS_KEYS.SMS_WEBHOOK_SECRET },
        select: { value: true },
      })
    )
    // Constant-time, because this is a bearer credential being compared against
    // a value an attacker chooses. The old form's `where value: orgSecret` was
    // an index lookup and gave nothing away; an equality in application code
    // would.
    if (!setting?.value || !secretsMatch(setting.value, orgSecret)) return null
    return organizationId
  }

  // The legacy path: no tenant to declare, because discovering it is the whole
  // point. Works today, returns nothing under row-level security.
  const secretSetting = await db.appSetting.findFirst({
    where: { key: ORG_SMS_KEYS.SMS_WEBHOOK_SECRET, value: orgSecret },
    select: { organizationId: true },
  })
  if (!secretSetting?.organizationId) return null

  log.warn('Inbound SMS webhook URL has no organisation and will stop working under RLS', {
    organizationId: secretSetting.organizationId,
    remedy: 'reissue the webhook URL from Settings -> SMS; it now includes &org=',
  })
  return secretSetting.organizationId
}
