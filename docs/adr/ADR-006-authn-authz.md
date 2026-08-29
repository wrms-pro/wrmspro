# ADR-006: Authentication and authorization

- **Status:** Accepted, with one decision **deferred** to Origo One (see "Open decision")
- **Date:** 2026-08-28

## Context

**Authentication** is Better Auth with email/password, TOTP two-factor, passkeys/WebAuthn, email
verification behind a server-side cooldown, secure cookies in production, and proxy-aware client-IP
extraction that correctly distrusts `x-forwarded-for`. It is a sound foundation and was left alone.

**Authorization** was not. Two linked defects, and the second is why the first mattered.

**1. Every permission check was skipped for a member with no custom role.**

```ts
const hasNoCustomRole = !membership?.roleId
if (!isOwnerOrAdmin && !roleIsAdmin && !hasNoCustomRole) { /* only here is anything checked */ }
```

That is a supported state, not a corner case — an invitation may carry a null `roleId`, and the
invite tests assert exactly that. An invited "member" landed with unrestricted access.

**2. `Role.onDelete` is `SetNull`**, which nulls `roleId` for everyone who held a deleted role,
feeding straight into (1). **Deleting a "Mechanic" role granted every mechanic full access** —
silently, with nothing in the audit log. A routine tidy-up was a privilege escalation.

The permission vocabulary is also coarse: 5 actions across 15 subjects, with no `jobs.assign`,
`quotes.approve`, `invoices.void`, `inventory.adjust` or `purchasing.*`. And `MANAGE` does not imply
the other actions, since `hasPermission` is an exact match — a trap for whoever configures roles.

## Decision

1. **The decision moves out of `withAuth` into `resolveAuthorization`**, a pure function that can be
   read and tested. It had been a chain of negated booleans in which the branch that skipped every
   check was the easiest to miss.

2. **`deleteRole` refuses while members still hold the role.** This closes the escalation outright,
   and costs nothing but an extra step on an admin action.

3. **The unassigned-member default becomes one named constant**, `UNASSIGNED_MEMBER_ACCESS`,
   documented and asserted by a test that fails the day it changes.

4. **Every failure carries an `ErrorCode`**, so callers branch on category rather than matching on
   message text.

## Open decision — for Origo One

`UNASSIGNED_MEMBER_ACCESS` is still `"full"`. **This reproduces today's behaviour deliberately.**

Setting it to `"none"` is a one-line edit and is the intended end state, but doing it unilaterally
would remove access from every existing member without a role the moment it deployed. It needs:

- a migration assigning every existing member an explicit role, and
- a decision on what each of the six named roles — owner, management, service advisor, mechanic,
  accounts, reception — actually grants.

That second part is a product decision about who may void an invoice or adjust stock. It is not
mine to invent, which is why it is recorded here rather than guessed at.

## The role editor and the checks must describe the same system

Generalising the `sendInvitation` escalation: a permission pair can drift from
the code in two directions, and both are silent.

**Required but ungrantable** — the check asks for a pair `permissionGroups` does
not offer, so no role can hold it and only the owner/admin short-circuits and
the unassigned-member default pass. Four pairs were in this state. Three were
report schedules (CREATE/UPDATE/DELETE on REPORTS, offered only View), now added
to the Reports group. Adding takes nothing away: no existing role held them, so
nobody loses access. The fourth is `MANAGE SETTINGS`, which stays ungrantable on
purpose — holding it would mean creating and assigning roles, which is admin
under another name — and every call site carries an explicit role check instead.

**Grantable but never required** — the editor renders a checkbox that gates
nothing. Three pairs are in this state: CREATE, UPDATE and DELETE on
WORK_ORDERS. A work order is a `ServiceRecord`, and every mutation of one is
gated on SERVICES, so unticking "Delete work orders" for the Mechanic role
restricts nothing while appearing to. False confidence is worse than a missing
control, because nobody goes looking for it.

**Open decision for Origo One**, deliberately not taken here: either wire the
work-order actions to those three (which changes access for existing roles, and
so needs the roles decision) or drop them from the editor. Both directions
change what an operator believes they have configured, which makes it a product
call rather than a cleanup. READ on WORK_ORDERS is real and is checked.

`permission-vocabulary.test.ts` now fails on either kind of drift, with an
allowlist per direction, and four further assertions that fail when an allowlist
entry stops describing the code — so the lists cannot quietly rot into fiction.

### Report recipients were not scoped to the workshop

Found while auditing the above. `ReportSchedule.recipients` holds user ids, and
the cron resolved them with `db.user.findMany({ where: { id: { in: ids } } })` —
no organisation filter — while `createReportSchedule` stored whatever array it
was given without checking membership. The picker only ever offers members
(`getOrgMembers`), so nothing in the product produces a bad list, but the action
is an endpoint.

A schedule pointed at a user id from another tenant would therefore have emailed
that person a PDF of this workshop's revenue, tax and past-due figures, on a
recurring basis. Closed at both ends: the cron now joins through
`organizationMembers`, which also protects schedules already stored and people
who have since left, and creation and update refuse a recipient who is not a
member rather than silently sending to fewer people than the schedule lists.

## `manage settings` is required but ungrantable

Seven files in `features/team/Actions` gate on
`{ action: MANAGE, subject: SETTINGS }`. Nothing can hold it: the Settings entry
in `permissionGroups` offers only View and Edit, so the role editor never
renders a "manage settings" checkbox and no `Permission` row with that pair can
be created through the product.

That leaves exactly four ways past the check:

| Route | Expected? |
|---|---|
| super admin | yes |
| `role` is owner or admin | yes |
| custom role with `isAdmin: true` | yes |
| **member with no custom role** (`UNASSIGNED_MEMBER_ACCESS`) | **no** |

The last one is the default state of every new member, so the requirement reads
like "administrators only" and behaves like "anyone we have not restricted yet".

**This was live in `sendInvitation`.** Its nine siblings each carry an explicit
owner/admin check; that one had a comment saying authorization was handled by
`requiredPermissions` and nothing else. `sendInvitationSchema` accepts
`role: "admin"`, and server actions are HTTP endpoints rather than UI
affordances, so an ordinary member could invite an administrator and accept from
a second account. That is escalation, and unlike the fail-open itself it
survives the fail-open being closed. Fixed by adding the same check, in the same
words `teamActions.inviteMember` already used.

A test now fails if any action gated on `manage settings` lacks an explicit role
check, and a second asserts the permission is still ungrantable -- because if it
ever becomes grantable, this reasoning has to be redone.

**Left for Origo One, not decided here:** `changeRole` is owner-only ("Only the
owner can change roles"), but an admin may invite a new person directly as
admin. So an admin cannot promote an existing member yet can bring in a new one
at their own level. That is inconsistent, but tightening it would remove a
workflow an existing customer may rely on, so it is flagged rather than changed.

## Super admin is not bootstrapped on cloud deployments

`user.create.after` promoted the first registered user to `isSuperAdmin`. That
is the correct bootstrap for a self-hosted install: someone stands the container
up, needs an administrator, and is the only person who can reach it.

It is wrong for a hosted deployment. Sign-up is public, so "first to register"
is a race, and `isSuperAdmin` is not a tenant role -- it short-circuits the
permission check in `resolveAuthorization` and the category check on the file
route, so it reads across every organisation on the deployment. The prize for
winning that race is every tenant's data.

`shouldBootstrapSuperAdmin` (`lib/superadmin-bootstrap.ts`) therefore returns
false whenever `TORQVOICE_MODE=cloud`, regardless of user count.

**This leaves a fresh cloud deployment with no super admin, deliberately.** The
only in-app way to set the flag is `toggleSuperAdmin`, which itself requires
super admin, so without a replacement path a cloud deploy would be locked out
of platform administration entirely. That path is:

```
npm run grant:superadmin -- someone@example.com
```

It promotes an account that already exists -- it never creates one, so no
credentials are issued by a script -- refuses to revoke the last remaining super
admin, and writes an audit entry with no `organizationId`, because the act is
platform-wide rather than any one tenant's.

The trade is deliberate: administration now requires database access rather than
merely being first to a public form. That is a much smaller set of people.

**The in-app super-admin actions wrote nothing until later.** The script above
audited its promotion from the start, but `withSuperAdmin` -- the wrapper every
platform action in the UI goes through -- had no audit option at all. Deleting a
user, deleting an organisation together with its Stripe subscription and files,
changing system settings, and granting or revoking super admin through the admin
screen all left no record anywhere. It now takes the same audit option
`withAuth` has, and those four use it.

Those events carry no organisation, since a super admin acts across tenants
rather than inside one. Both readers of the audit table filter by
`organizationId`, so nothing renders them today; they exist so the operator can
answer "who deleted this workshop?" from the database. An admin audit view is
the obvious follow-up, and would need labels for the five action names, which
are exempted from the localisation check for exactly as long as nothing shows
them.

**Unverified:** the script has never been executed against a database. Its
argument handling and its `DATABASE_URL` precondition were exercised; every path
that reads or writes was not. Treat the first run as untested code.

## Alternatives considered

**Fail closed immediately.** Correct in principle, and it would have locked real users out on
deploy with no migration path. Rejected as a change that must be sequenced, not rushed.

**Infer permissions from the built-in `role` string.** Rejected — role-name checks are precisely
what the explicit-permission requirement exists to replace, and the custom-role system already
exists.

**Cascade-delete members holding a deleted role, or block the delete silently.** Rejected: deleting
a role should not delete people, and a silent block is worse UX than an explanatory refusal.

## Consequences

**Good.** The escalation path is closed. The fail-open is now visible, named, tested, and one line
from being fixed. The denial path records *which rule* denied it, which makes the audit log useful
rather than merely present.

**Costs.** The default is still permissive — the risk is unchanged until the decision above is made.
This ADR is the record that it is deliberate rather than unnoticed.

**Known gaps.** The permission vocabulary still lacks the fine-grained verbs. Better Auth's session
`cookieCache` is 5 minutes, so a role change takes up to five minutes to take effect — acceptable
when widening access, worth closing for revocation. The first registered user is auto-promoted to
super admin, which is a race on day one of a hosted deployment.
