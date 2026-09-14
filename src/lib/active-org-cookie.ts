import { cookies } from 'next/headers'

export const ACTIVE_ORG_COOKIE = 'active-org-id'

/**
 * The workshop the user is acting in, when they belong to more than one.
 *
 * Five server actions each wrote this cookie with their own copy of the
 * options, and none of them marked it `secure`, so over HTTPS it was still
 * sent on a plain-HTTP request to the same host. Every reader re-validates
 * the value against real membership, which is why that never leaked anything;
 * it is still a cookie that names an account's workshop, and it goes over TLS
 * only.
 *
 * `secure` is derived the same way Better Auth derives it for the session
 * cookie, so the two never disagree on a deployment.
 */
export async function setActiveOrgCookie(organizationId: string): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set(ACTIVE_ORG_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: (process.env.NEXT_PUBLIC_APP_URL ?? '').startsWith('https://'),
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  })
}

export async function clearActiveOrgCookie(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete(ACTIVE_ORG_COOKIE)
}
