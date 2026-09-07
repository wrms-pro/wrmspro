/**
 * Demo mode blocks what `lib/demo.ts` says it blocks.
 *
 * The policy in that file is specific: actions that send external messages,
 * invite users, or touch billing and admin-level state are blocked, and
 * ordinary CRUD deliberately is not, because a demo visitor should be able to
 * use the app.
 *
 * Applying it was uneven, and the pattern was the usual one -- a guarded
 * sibling next to an unguarded twin. `sendInvitation` was guarded and
 * `inviteMember` was not, though inviting is the second item on that list and
 * sends real email from a public instance. `createWebhook`, `updateWebhook`,
 * `sendTestWebhook` and `retryWebhookDelivery` were guarded while
 * `toggleWebhook` was not, so a visitor could not create outbound delivery but
 * could switch it on.
 *
 * This lists the actions the policy covers, so a new one has to be classified
 * rather than acquire a guard by whether it was copied from a guarded
 * neighbour.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withoutComments } from '../helpers/strip-comments'

/** Actions in the blocked categories, and which category. */
const MUST_BE_GUARDED: Array<[file: string, action: string, why: string]> = [
  // Invites users.
  ['features/team/Actions/teamActions.ts', 'inviteMember', 'invites a user'],
  ['features/team/Actions/sendInvitation.ts', 'sendInvitation', 'invites a user'],

  // Sends external messages, or arranges for them to be sent.
  ['features/webhooks/Actions/webhookActions.ts', 'createWebhook', 'outbound delivery'],
  ['features/webhooks/Actions/webhookActions.ts', 'updateWebhook', 'outbound delivery'],
  ['features/webhooks/Actions/webhookActions.ts', 'toggleWebhook', 'enables outbound delivery'],
  ['features/webhooks/Actions/webhookActions.ts', 'sendTestWebhook', 'sends immediately'],
  ['features/webhooks/Actions/webhookActions.ts', 'retryWebhookDelivery', 'sends immediately'],

  // Admin-level state on a shared instance.
  ['features/webhooks/Actions/webhookActions.ts', 'deleteWebhook', 'admin-level state'],
  ['features/webhooks/Actions/webhookActions.ts', 'rotateWebhookSecret', 'rotates a secret'],
]

/** Read one exported action's body. */
function actionBody(file: string, action: string): string | null {
  const source = withoutComments(readFileSync(join(process.cwd(), 'src', file), 'utf8'))
  const start = source.indexOf(`export async function ${action}(`)
  if (start === -1) return null
  const next = source.indexOf('\nexport async function ', start + 1)
  return source.slice(start, next === -1 ? undefined : next)
}

describe.each(MUST_BE_GUARDED)('%s %s', (file, action, why) => {
  const body = actionBody(file, action)

  it('still exists', () => {
    // Vacuity guard: a renamed action would otherwise leave this entry passing
    // against nothing.
    expect(body, `${action} is gone from ${file}; update this list`).not.toBeNull()
  })

  it(`is demo-guarded, because it ${why}`, () => {
    expect(
      body ?? '',
      `${action} ${why}, which lib/demo.ts says demo mode blocks, and it has no ` +
        'demoGuard() call.'
    ).toContain('demoGuard()')
  })
})

describe('ordinary CRUD stays usable on the demo', () => {
  // The other half of the policy, and the easier half to break by adding
  // guards everywhere "to be safe". A demo nobody can type into is not a demo.
  it.each([
    ['features/vehicles/Actions/vehicleActions.ts', 'createVehicle'],
    ['features/customers/Actions/customerActions.ts', 'createCustomer'],
  ])('%s %s is not guarded', (file, action) => {
    const body = actionBody(file, action)
    expect(body, `${action} is gone from ${file}`).not.toBeNull()
    expect(
      body ?? '',
      `${action} is ordinary CRUD; lib/demo.ts says that is deliberately not blocked`
    ).not.toContain('demoGuard()')
  })
})
