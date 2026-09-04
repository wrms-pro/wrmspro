/**
 * The role editor and the permission checks must describe the same system.
 *
 * Two ways they drift, both found in this codebase, both silent:
 *
 *   Required but ungrantable. `permissionGroups` never offers the pair, so no
 *   role can hold it, so the only things that satisfy the check are the
 *   owner/admin short-circuits and the unassigned-member fail-open. It reads as
 *   "administrators only" and behaves as "anyone not yet restricted". This is
 *   how a mechanic could invite an administrator: sendInvitation was gated on
 *   `manage settings`, which nobody can hold.
 *
 *   Grantable but never required. The editor renders a checkbox that gates
 *   nothing. An owner unticks "Delete work orders" for the Mechanic role,
 *   believes mechanics cannot delete work orders, and is wrong. False
 *   confidence is worse than a missing control, because nobody goes looking.
 *
 * Both lists below are allowlists with reasons, and both are checked for
 * staleness, so an entry that stops describing the code has to be removed.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PermissionAction, permissionGroups, PermissionSubject } from '@/lib/permissions'
import { withoutComments } from '../helpers/strip-comments'

const SRC = join(process.cwd(), 'src')

/** Pairs a check requires that no role can hold. */
const UNGRANTABLE_ON_PURPOSE: Record<string, string> = {
  'MANAGE:SETTINGS':
    'Administering the team is owner/admin only, and deliberately not delegable: ' +
    'holding it would mean creating roles and assigning them, which is admin by ' +
    'another name. All seven call sites carry an explicit role check as well -- ' +
    'manage-settings-needs-a-guard.test.ts enforces that, and it is what actually ' +
    'stops an ordinary member.',
}

/** Pairs the editor offers that no check consults. */
const UNCHECKED_ON_PURPOSE: Record<string, string> = {
  'CREATE:WORK_ORDERS': WORK_ORDER_NOTE(),
  'UPDATE:WORK_ORDERS': WORK_ORDER_NOTE(),
  'DELETE:WORK_ORDERS': WORK_ORDER_NOTE(),

  'CREATE:INVOICES': INVOICE_NOTE(),
  'READ:INVOICES': INVOICE_NOTE(),
  'UPDATE:INVOICES': INVOICE_NOTE(),
  'DELETE:INVOICES': INVOICE_NOTE(),
  'APPROVE:INVOICES': INVOICE_NOTE(),
  'VOID:INVOICES': INVOICE_NOTE(),
}

function INVOICE_NOTE(): string {
  return (
    'TEMPORARY, and tied to work in flight. The Invoice model exists but the ' +
    'split out of ServiceRecord is not finished, so no action gates on ' +
    'INVOICES yet -- invoicing is still reached through SERVICES. These six ' +
    'checkboxes are therefore inert today. They are kept rather than removed ' +
    'because they are the permissions the split is being built towards, ' +
    'including the two verbs the original brief asked for and the app did not ' +
    'have: approve and void. Delete these entries as the invoice actions land; ' +
    'if the split is abandoned, delete the checkboxes instead.'
  )
}

function WORK_ORDER_NOTE(): string {
  return (
    'OPEN DECISION for Origo One. A work order is a ServiceRecord, and every ' +
    'mutation of one is gated on SERVICES -- create, update and delete. These ' +
    'three checkboxes therefore restrict nothing, while appearing to. Either ' +
    'wire the work-order actions to them (which changes access for existing ' +
    'roles and needs the roles decision) or drop them from the editor. Not ' +
    'decided here: both directions alter what an operator believes they have ' +
    'configured. READ on WORK_ORDERS is real and is checked.'
  )
}

const key = (action: string, subject: string) => `${action}:${subject}`

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__' || entry === 'generated') continue
      sourceFiles(full, out)
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      out.push(full)
    }
  }
  return out
}

/** Every (action, subject) a check asks for, with where it was asked. */
function requiredPairs(): Map<string, string[]> {
  const found = new Map<string, string[]>()
  const pattern = /action:\s*PermissionAction\.(\w+),\s*subject:\s*PermissionSubject\.(\w+)/g

  for (const file of sourceFiles(SRC)) {
    if (file.endsWith(`lib${sep}permissions.ts`)) continue
    // A commented-out pair is not a requirement the code makes.
    const source = withoutComments(readFileSync(file, 'utf8'))
    if (!source.includes('PermissionAction.')) continue
    for (const match of source.matchAll(pattern)) {
      const k = key(match[1], match[2])
      found.set(k, [
        ...(found.get(k) ?? []),
        file
          .slice(SRC.length + 1)
          .split(sep)
          .join('/'),
      ])
    }
  }
  return found
}

const grantable = new Set(
  permissionGroups.flatMap((group) =>
    group.permissions.map((permission) =>
      key(
        Object.keys(PermissionAction)[Object.values(PermissionAction).indexOf(permission.action)],
        Object.keys(PermissionSubject)[Object.values(PermissionSubject).indexOf(group.subject)]
      )
    )
  )
)

const required = requiredPairs()

describe('permission vocabulary', () => {
  it('found both sides', () => {
    // Vacuity guard: an enum rename would otherwise empty these and pass.
    expect(grantable.size).toBeGreaterThan(40)
    expect(required.size).toBeGreaterThan(40)
  })

  it('every required permission can be granted to a role', () => {
    const undocumented = [...required.keys()]
      .filter((k) => !grantable.has(k))
      .filter((k) => !(k in UNGRANTABLE_ON_PURPOSE))
    expect(
      undocumented,
      'A check requires a permission no role can hold, so only owner/admin and ' +
        'the unassigned-member default pass it. Add it to permissionGroups, or ' +
        'document it in UNGRANTABLE_ON_PURPOSE and give every call site an ' +
        'explicit role check.'
    ).toEqual([])
  })

  it('every grantable permission is actually checked somewhere', () => {
    const undocumented = [...grantable]
      .filter((k) => !required.has(k))
      .filter((k) => !(k in UNCHECKED_ON_PURPOSE))
    expect(
      undocumented,
      'The role editor offers a checkbox that gates nothing. Wire it to the ' +
        'actions it names, remove it, or document it in UNCHECKED_ON_PURPOSE.'
    ).toEqual([])
  })

  describe('the allowlists still describe the code', () => {
    it('nothing in UNGRANTABLE_ON_PURPOSE has become grantable', () => {
      expect(Object.keys(UNGRANTABLE_ON_PURPOSE).filter((k) => grantable.has(k))).toEqual([])
    })

    it('nothing in UNCHECKED_ON_PURPOSE has become checked', () => {
      expect(Object.keys(UNCHECKED_ON_PURPOSE).filter((k) => required.has(k))).toEqual([])
    })

    it('nothing in UNGRANTABLE_ON_PURPOSE has stopped being required', () => {
      expect(Object.keys(UNGRANTABLE_ON_PURPOSE).filter((k) => !required.has(k))).toEqual([])
    })

    it('nothing in UNCHECKED_ON_PURPOSE has stopped being offered', () => {
      expect(Object.keys(UNCHECKED_ON_PURPOSE).filter((k) => !grantable.has(k))).toEqual([])
    })
  })
})
