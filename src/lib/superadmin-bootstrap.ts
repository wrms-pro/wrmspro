/**
 * Whether a newly registered user should become platform super admin.
 *
 * The rule is "the first person to register owns the platform", which is
 * exactly right for a self-hosted install -- someone stands the container up
 * and needs an administrator, and they are the only person who can reach it --
 * and exactly wrong for a hosted one, where sign-up is open to the public. On a
 * fresh cloud environment that turns platform administration into a race, and
 * what the winner gets is every tenant's data.
 *
 * A super admin is not a tenant role. `isSuperAdmin` short-circuits the
 * permission check in `resolveAuthorization` and the category check on the file
 * route, so it reads across organisation boundaries.
 *
 * Pulled out of the Better Auth `user.create.after` hook so the rule can be
 * read and tested on its own, rather than only by standing up an auth server.
 */

export type BootstrapContext = {
  /** Users in the database *including* the one just created. */
  userCount: number
  /** True when this deployment serves many tenants, per TORQVOICE_MODE. */
  cloudMode: boolean
}

/**
 * Cloud deployments provision their super admin deliberately instead, so this
 * is always false there -- including for the very first user, which is the case
 * the rule exists to refuse.
 */
export function shouldBootstrapSuperAdmin({ userCount, cloudMode }: BootstrapContext): boolean {
  if (cloudMode) return false
  return userCount === 1
}
