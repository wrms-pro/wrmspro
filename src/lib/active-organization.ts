/**
 * Which organisation a user is acting in when they have not chosen one.
 *
 * The `active-org-id` cookie is the explicit choice and always wins. This is
 * the fallback: first page load after signing in, a cleared cookie, a fresh
 * device.
 *
 * It used to be `findFirst({ where: { userId } })` with **no `orderBy`**.
 * Postgres is then free to return whatever row the planner yields first, and
 * that can change between queries, after a VACUUM, or when the plan changes. A
 * user who belongs to more than one workshop could therefore land in a
 * different one on different page loads -- and two concurrent requests in the
 * same session could disagree, so a record created in one organisation would
 * not appear in the list the user was looking at.
 *
 * Multi-org membership is a supported, paid-for feature: plans allow up to
 * 999,999 organisations, and `@@unique([userId, organizationId])` exists
 * precisely so one user can hold many memberships.
 */

export type SelectableMembership = {
  id: string
  organizationId: string
  role?: string | null
}

/**
 * Pick the default organisation, deterministically.
 *
 * Ownership first: someone who owns a workshop and was also invited to another
 * should land in their own. Then the earliest membership, which is the one they
 * have had longest and almost always the one they mean. `id` breaks the tie --
 * cuids embed a timestamp, so ascending id is chronological, and using it as
 * the final key guarantees a total order rather than merely a better one.
 *
 * Returns null for a user with no memberships, which callers already handle:
 * `withAuth` turns it into "No organization found".
 */
export function pickDefaultMembership<T extends SelectableMembership>(memberships: T[]): T | null {
  if (memberships.length === 0) return null

  return [...memberships].sort((a, b) => {
    const ownership = ownershipRank(a.role) - ownershipRank(b.role)
    if (ownership !== 0) return ownership
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })[0]
}

/** Lower sorts first. */
function ownershipRank(role: string | null | undefined): number {
  if (role === 'owner') return 0
  if (role === 'admin') return 1
  return 2
}
