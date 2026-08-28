/**
 * Grant or revoke platform super admin, from the server.
 *
 *   npm run grant:superadmin -- someone@example.com
 *   npm run grant:superadmin -- someone@example.com --revoke
 *   npm run grant:superadmin -- --list
 *
 * Cloud deployments do not promote their first registered user (see
 * `lib/superadmin-bootstrap.ts`), because sign-up is public and that would make
 * platform administration a race. This is how they get their first one instead:
 * deliberately, by somebody who already has database access, which is a much
 * smaller set of people than "anyone who can reach the sign-up page".
 *
 * Super admin is not a tenant role. It short-circuits the permission check in
 * `resolveAuthorization` and the category check on the file route, so it reads
 * across every organisation on the deployment. Grant it to as few people as the
 * job allows.
 *
 * The user must already exist -- this promotes an account, it does not create
 * one, so nobody is issued credentials by a script. Every change is written to
 * the audit log with no `organizationId`, because the act is platform-wide
 * rather than belonging to any one tenant.
 */
// Reuses the application's configured client rather than opening a second one,
// so the script cannot drift from the app's pool and adapter settings.
import { db } from '../src/lib/db'

function report(line = ''): void {
  // biome-ignore lint/suspicious/noConsole: this script's output is its product
  console.warn(line)
}

async function list(): Promise<void> {
  const admins = await db.user.findMany({
    where: { isSuperAdmin: true },
    select: { email: true, name: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  })

  if (admins.length === 0) {
    report('No super admins. Nobody can administer this deployment.')
    return
  }

  report(`${admins.length} super admin(s):`)
  for (const admin of admins) {
    report(`  ${admin.email}${admin.name ? `  (${admin.name})` : ''}`)
  }
}

async function setSuperAdmin(email: string, grant: boolean): Promise<number> {
  const user = await db.user.findFirst({
    where: { email },
    select: { id: true, email: true, isSuperAdmin: true },
  })

  if (!user) {
    report(`No user with email ${email}.`)
    report('This promotes an existing account; it does not create one.')
    report('Ask them to register first, then run this again.')
    return 1
  }

  if (user.isSuperAdmin === grant) {
    report(`${email} is already ${grant ? 'a super admin' : 'not a super admin'}. Nothing to do.`)
    return 0
  }

  // Revoking the last super admin locks everyone out of platform
  // administration, and the only way back is another run of this script.
  if (!grant) {
    const remaining = await db.user.count({ where: { isSuperAdmin: true, NOT: { id: user.id } } })
    if (remaining === 0) {
      report(`Refusing: ${email} is the only super admin on this deployment.`)
      report('Grant it to someone else first, then revoke this one.')
      return 1
    }
  }

  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { isSuperAdmin: grant } }),
    db.auditLog.create({
      data: {
        action: grant ? 'super_admin.granted' : 'super_admin.revoked',
        entity: 'User',
        entityId: user.id,
        message: `${grant ? 'Granted' : 'Revoked'} super admin for ${email} via grant-super-admin script`,
        // No organizationId: this is a platform-wide act, not a tenant's.
        metadata: { email, grantedBy: 'script', runAs: process.env.USER ?? process.env.USERNAME },
      },
    }),
  ])

  report(`${grant ? 'Granted' : 'Revoked'} super admin for ${email}.`)
  report('They must sign out and back in: the session cache holds the old value for up to 5 minutes.')
  return 0
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)

  // Checked here rather than by matching Prisma's failure text: without a
  // connection string Prisma reports an "invalid invocation" and a code frame
  // with no cause line, which tells an operator nothing about what to fix.
  if (!process.env.DATABASE_URL) {
    report('DATABASE_URL is not set. Point it at the deployment you mean to change.')
    process.exit(1)
  }

  if (args.includes('--list')) {
    await list()
    process.exit(0)
  }

  const email = args.find((arg) => !arg.startsWith('--'))
  if (!email) {
    report('Usage: npm run grant:superadmin -- <email> [--revoke]')
    report('       npm run grant:superadmin -- --list')
    process.exit(1)
  }

  process.exit(await setSuperAdmin(email, !args.includes('--revoke')))
}

main()
  .catch((error) => {
    report(`Failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
