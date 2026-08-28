import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { auth } from './auth'
import { db } from './db'
import { pickDefaultMembership } from './active-organization'

export const getCachedSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() })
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
