/**
 * SMS message wording.
 *
 * The definitions moved to `lib/notifications/templates.ts`, which holds every
 * channel's wording in one registry — the same eight messages were previously
 * listed in four places that had to agree and did not.
 *
 * These two exports stay because six components import them. They are views
 * onto the registry now rather than a second copy of it.
 */
import { defaultsFor, interpolate } from '@/lib/notifications/templates'

/** Default SMS wording, by setting key. */
export const SMS_TEMPLATE_DEFAULTS: Record<string, string> = defaultsFor('sms')

/**
 * Replace `{variable_name}` placeholders in a template string with actual
 * values. An unknown placeholder is left as written — see the registry for why.
 */
export const interpolateSmsTemplate = interpolate
