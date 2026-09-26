/**
 * A foreign key taken from the request body points inside the caller's tenant.
 *
 * `check:tenancy` proves every query filters by `organizationId`. It says
 * nothing about the *values* written into a row. A `customerId` read off the
 * request body and stored on a vehicle is never queried cross-tenant -- it is
 * simply pointed at another workshop's row, and every later read follows it
 * happily. The invoice resolves its customer through the vehicle, so that one
 * prints another workshop's customer on this workshop's paperwork.
 *
 * Six of these were found, and the telling part is that five had a sibling
 * that already did the check: `createScheduledMessage` validated what
 * `updateScheduledMessage` did not, and `assignRole` and `sendInvitation`
 * validated the `roleId` that the third role-writing action did not. They were
 * omissions, not decisions.
 *
 * Source-level because the property is "this action looks the target up before
 * trusting it", and there is no database here to point across tenants.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withoutComments } from '../helpers/strip-comments'

/**
 * Each entry: the action file, the foreign key it writes from input, and the
 * model a scoped lookup must name before the write.
 *
 * The client prefix is deliberately absent: `customer.findFirst` matches
 * whether the file writes `db.` or `tx.`. What matters is that the lookup
 * happens and is scoped, not which client issues it -- and a file being
 * converted to `withTenant` swaps one for the other, which an earlier version
 * of this gate reported as a missing ownership check.
 */
const GUARDED = [
  ['features/vehicles/Actions/vehicleActions.ts', 'customerId', 'customer.findFirst'],
  ['features/team/Actions/assignRole.ts', 'roleId', 'role.findFirst'],
  ['features/team/Actions/sendInvitation.ts', 'roleId', 'role.findFirst'],
  ['features/workboard/Actions/technicianActions.ts', 'userId', 'organizationMember.findFirst'],
  [
    'features/scheduled-messages/Actions/scheduledMessageActions.ts',
    'customerId',
    'customer.findFirst',
  ],
  [
    'features/vehicles/Actions/findingActions.ts',
    'resolvedServiceRecordId',
    'serviceRecord.findFirst',
  ],
  // A manual time entry names both from the Add entry dialog.
  ['features/timesheets/Actions/timesheetActions.ts', 'serviceRecordId', 'serviceRecord.findFirst'],
  ['features/timesheets/Actions/timesheetActions.ts', 'technicianId', 'technician.findFirst'],
] as const

const read = (file: string) =>
  withoutComments(readFileSync(join(process.cwd(), 'src', file), 'utf8'))

describe.each(GUARDED)('%s', (file, foreignKey, lookup) => {
  const source = read(file)

  it(`still writes ${foreignKey} from client input`, () => {
    // Vacuity guard. If the write is gone the assertion below proves nothing,
    // and this entry should be removed rather than left passing.
    expect(source, `${file} no longer writes ${foreignKey} from input`).toMatch(
      new RegExp(`${foreignKey}:\\s*(?:data|input|parsed)\\.`)
    )
  })

  it(`looks the ${foreignKey} target up inside the organisation first`, () => {
    expect(
      source,
      `${file} writes ${foreignKey} from the request body without checking it belongs ` +
        `to the caller's organisation. Look it up with ${lookup} scoped by organizationId.`
    ).toContain(lookup)
  })

  it('scopes that lookup by organizationId', () => {
    const guard = new RegExp(
      `${lookup.replace(/\./g, '\\.')}\\(\\{\\s*where:\\s*\\{[^}]*organizationId`
    )
    expect(source, `the lookup in ${file} is not scoped to the organisation`).toMatch(guard)
  })
})
