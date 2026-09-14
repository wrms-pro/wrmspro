import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { unstable_rethrow } from 'next/navigation'
import { auth } from './auth'
import { db } from './db'
import { pickDefaultMembership } from './active-organization'
import { logger } from './logger'

const log = logger.child({ component: 'cached-session' })

export const getCachedSession = cache(async () => {
  try {
    return await auth.api.getSession({ headers: new Headers(await headers()) })
  } catch (error) {
    // Next signals "this route cannot be prerendered" by throwing from
    // headers(); at build time that is the expected outcome for every page
    // here, not a failure, and it was being written to the build log as one
    // -- seventeen stack traces per build. Rethrown untouched.
    unstable_rethrow(error)
    // Anything else is rethrown too: the caller still fails, this only makes
    // the reason visible. Through the logger rather than console so the line
    // carries fields and reaches wherever the rest of the server's output goes.
    log.error('getSession failed', { err: error })
    throw error
  }
})

export const getCachedMembership = cache(async (userId: string) => {
  const cookieStore = await cookies()
  const activeOrgCookie = cookieStore.get('active-org-id')?.value

  const select = {
    // id is selected purely to give the fallback below a deterministic tiebreak.
    id: true,
    organizationId: true,
    role: true,
    roleId: true,
    customRole: {
      select: { isAdmin: true, permissions: { select: { action: true, subject: true } } },
    },
  } as const

  if (activeOrgCookie) {
    const m = await db.organizationMember.findFirst({
      where: { userId, organizationId: activeOrgCookie },
      select,
    })
    if (m) return m
  }

  // No explicit choice: pick deterministically. This was findFirst with no
  // orderBy, which lets Postgres return whichever row the planner yields first
  // -- so a user in more than one workshop could land in a different one on
  // each page load, and two concurrent requests could disagree about which
  // organisation they were acting in.
  //
  // findMany is safe here: memberships are per user and few, and the row is
  // already fetched once per request by React's cache().
  const memberships = await db.organizationMember.findMany({ where: { userId }, select })
  return pickDefaultMembership(memberships)
})
