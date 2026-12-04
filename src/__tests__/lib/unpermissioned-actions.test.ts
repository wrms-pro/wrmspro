/**
 * Every mutating action either checks a permission, checks a role, or is listed
 * here with the reason it needs neither.
 *
 * Omitting `requiredPermissions` does not mean "locked down". It means the
 * required list is empty, `[].every(...)` is `true`, and `resolveAuthorization`
 * returns `granted_by_role` for anyone -- including a member holding a custom
 * role with nothing ticked at all. The permissive reading is easy to miss
 * because the code says nothing; there is no line to review.
 *
 * That is how `deleteContent` came to be callable by any member. It cascades
 * through vehicles, customers, quotes, inventory and every service record,
 * invoice and payment beneath them, and the only obstacle was a typed
 * confirmation in a dialog the settings page showed to everybody.
 *
 * So the rule is: if an action's name says it changes something, it must state
 * who may. The list below is not a place to park things -- each entry has to
 * say why no check is the right answer, and a stale entry fails the suite.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const FEATURES = join(process.cwd(), 'src/features')

/** Verbs that mean the action changes state. */
const MUTATING =
  /^(create|update|delete|remove|set|assign|approve|void|issue|send|import|reset|convert|apply|cancel|resume|toggle|mark|generate|upload|revoke|disconnect|restore|merge|bulk)/i

/**
 * Actions that legitimately require no permission or role check.
 *
 * Three shapes qualify, and nothing else should be added without one of them:
 *   - the action only touches the caller's own row (their notifications, their
 *     dashboard, their account),
 *   - it is reached by an unauthenticated customer holding a capability token,
 *     which is the authorization,
 *   - it is guarded by `withSuperAdmin`, which is stricter than anything here.
 */
const NO_CHECK_NEEDED: Record<string, string> = {
  // The admin/* actions are not listed: withSuperAdmin counts as stating who
  // may call them, and the staleness check below rejects an entry for anything
  // already covered.

  // --- the caller's own data ---
  'dashboard/Actions/customCardActions.ts::createDashboardWidget':
    "The caller's own dashboard widgets, scoped by userId.",
  'dashboard/Actions/customCardActions.ts::updateDashboardWidget':
    "The caller's own dashboard widgets, scoped by userId.",
  'dashboard/Actions/customCardActions.ts::deleteDashboardWidget':
    "The caller's own dashboard widgets, scoped by userId.",
  'dashboard/Actions/dashboardLayoutActions.ts::resetDashboardLayout':
    "The caller's own dashboard layout.",
  'notifications/Actions/notificationActions.ts::markNotificationRead':
    "The caller's own notifications.",
  'notifications/Actions/notificationActions.ts::markAllNotificationsRead':
    "The caller's own notifications.",
  'notifications/Actions/notificationActions.ts::deleteNotification':
    "The caller's own notifications.",
  'users/Actions/versionActions.ts::markVersionSeen': "The caller's own last-seen version marker.",
  'signatures/Actions/signatureActions.ts::deleteMemberSignature':
    "The caller's own digital touch signature, scoped by userId.",
  'settings/Actions/passkeyActions.ts::deletePasskey':
    "The caller's own registered passkeys, strictly scoped by userId.",
  'settings/Actions/accountActions.ts::revokeUserSession':
    "The caller's own signed-in device sessions, strictly scoped by userId.",
  'settings/Actions/accountActions.ts::revokeOtherUserSessions':
    "The caller's own signed-in device sessions, strictly scoped by userId.",
  'settings/Actions/deleteAccount.ts::deleteAccount':
    "Deletes the caller's own account. Requiring a permission would let an " +
    'organisation trap someone in it.',
  'team/Actions/createNewOrganization.ts::createNewOrganization':
    'Creates a new organisation for the caller, who becomes its owner. Bounded ' +
    "by the plan's maxOrganizations rather than by a permission.",

  // --- customer-facing, authorized by a capability token ---
  'portal/Actions/portalActions.ts::createServiceRequest':
    'Customer portal. The caller is not a staff user; the portal session token ' +
    '(withPortalAuth) is the authorization, and the vehicle is checked against ' +
    'that customer.',
  'portal/Actions/publicBookingActions.ts::createPublicBooking':
    'Public booking widget. The caller is a member of the public, so there is no ' +
    'membership to check a permission against. Refused unless the workshop has ' +
    'switched its portal on and its plan includes it (isPortalOpen), and gated ' +
    'by a Cloudflare Turnstile token verified inside the action.',
  'inspections/Actions/quoteRequestActions.ts::createQuoteRequest':
    'Public inspection share link. The token in the URL is the authorization.',
  'inspections/Actions/quoteRequestActions.ts::cancelQuoteRequest':
    'Public inspection share link. The token in the URL is the authorization.',

  // --- looked at, judged acceptable, worth revisiting ---
  'onboarding/Actions/checklistActions.ts::removeSampleData':
    'Deletes only rows recorded in SAMPLE_DATA_IDS_KEY at seeding time, so it ' +
    'cannot reach real data. Any member may tidy the demo content away.',
  'inventory/Actions/inventoryActions.ts::deleteOrphanedUploads':
    "Deletes files under this organisation's own /inventory/ folder and skips " +
    'anything else, so the blast radius is inventory images within the tenant. ' +
    'It is called to clean up after an abandoned upload, so gating it on ' +
    'DELETE INVENTORY would leave litter for anyone holding only CREATE. ' +
    'REVISIT with the roles decision.',
  'email/Actions/emailActions.ts::sendNotificationEmail':
    "Sends from the workshop's configured sender to an address the caller " +
    "chooses, so any member can send mail carrying the workshop's name. " +
    'Gated behind the smtp feature and the emailEnabled setting, and staff ' +
    'emailing customers is the point of it. REVISIT with the roles decision: ' +
    'if "mechanic" should not be able to, this needs a permission.',
}

type Action = { file: string; name: string; body: string }

function actionFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__') continue
      actionFiles(full, out)
    } else if (entry.endsWith('.ts') && full.includes(`${sep}Actions${sep}`)) {
      out.push(full)
    }
  }
  return out
}

function exportedActions(): Action[] {
  const found: Action[] = []
  for (const full of actionFiles(FEATURES)) {
    const source = readFileSync(full, 'utf8')
    const file = full
      .slice(FEATURES.length + 1)
      .split(sep)
      .join('/')
    const starts = [...source.matchAll(/export async function (\w+)\s*\(/g)]
    starts.forEach((match, index) => {
      const end = starts[index + 1]?.index ?? source.length
      found.push({ file, name: match[1], body: source.slice(match.index, end) })
    })
  }
  return found
}

/**
 * Strip comments before looking for a check.
 *
 * Without this the gate is satisfied by prose. The comment explaining *why*
 * deleteContent needed a guard contains the word `requiredPermissions`, so the
 * first version of this file went green with the guard deleted -- it was
 * matching the explanation rather than the code. A gate that a comment can
 * satisfy is worse than none, because it reads as proof.
 */
function withoutComments(body: string): string {
  return body.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*/g, ' ')
}

/** Whether the action states who may call it, by any of the means in use. */
function statesWhoMayCall(body: string): boolean {
  const code = withoutComments(body)
  if (code.includes('requiredPermissions')) return true
  if (code.includes('withSuperAdmin')) return true
  return /role\s*[!=]==\s*["'](owner|admin|member)["']|!isAdmin|isSuperAdmin/.test(code)
}

const mutating = exportedActions().filter((action) => MUTATING.test(action.name))
const key = (action: Action) => `${action.file}::${action.name}`

describe('mutating actions state who may call them', () => {
  it('found the actions', () => {
    // Vacuity guard: a directory rename would otherwise empty this and pass.
    expect(mutating.length).toBeGreaterThan(80)
  })

  it('every one either checks something or is documented', () => {
    const undocumented = mutating
      .filter((action) => !statesWhoMayCall(action.body))
      .map(key)
      .filter((k) => !(k in NO_CHECK_NEEDED))

    expect(
      undocumented,
      'A mutating action has no permission and no role check. Omitting ' +
        'requiredPermissions admits every member, including one holding a role ' +
        'with nothing ticked. Add a check, or document why none is needed in ' +
        'NO_CHECK_NEEDED.'
    ).toEqual([])
  })

  it('the documented list has not gone stale', () => {
    // An entry naming an action that has since gained a check, been renamed, or
    // been deleted should be removed, or the list stops describing the code.
    const live = new Set(mutating.map(key))
    const stale = Object.keys(NO_CHECK_NEEDED).filter(
      (k) => !live.has(k) || statesWhoMayCall(mutating.find((a) => key(a) === k)?.body ?? '')
    )
    expect(stale, 'NO_CHECK_NEEDED names an action that no longer needs an entry').toEqual([])
  })
})

describe('the destructive ones are guarded', () => {
  // Named explicitly so these cannot be quietly downgraded into the allowlist.
  it.each([
    ['settings/Actions/deleteContent.ts', 'deleteContent'],
    ['subscription/Actions/subscriptionActions.ts', 'cancelSubscription'],
    ['subscription/Actions/subscriptionActions.ts', 'resumeSubscription'],
    ['team/Actions/deleteWorkshop.ts', 'deleteWorkshop'],
    ['team/Actions/sendInvitation.ts', 'sendInvitation'],
  ])('%s :: %s', (file, name) => {
    const action = mutating.find((a) => a.file === file && a.name === name)
    expect(action, `${file}::${name} not found`).toBeDefined()
    expect(statesWhoMayCall(action?.body ?? '')).toBe(true)
  })
})
