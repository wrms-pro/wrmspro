import { NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { withTenant } from '@/lib/tenant-db'
import { CUSTOMER_SESSION_COOKIE, CUSTOMER_SESSION_DURATION } from '@/lib/customer-session'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { rateLimit } from '@/lib/rate-limit'

function getBaseUrl(requestUrl: string): string {
  // Prefer configured app URL, fall back to request origin
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`
  return new URL(requestUrl).origin
}

export async function GET(request: Request, { params }: { params: Promise<{ orgId: string }> }) {
  // The SMS verify beside this one is limited at 5/min. Both are a guess at a
  // token that grants a customer session, and this one had no ceiling at all.
  const limited = await rateLimit(request, { limit: 5, windowMs: 60_000 })
  if (limited) return limited

  const { orgId: orgParam } = await params
  const { searchParams } = new URL(request.url)
  const token = searchParams.get('token')
  const baseUrl = getBaseUrl(request.url)

  const loginUrl = `${baseUrl}/portal/${orgParam}/auth/login`

  if (!token) {
    return NextResponse.redirect(
      `${loginUrl}?error=${encodeURIComponent('Missing verification token.')}`
    )
  }

  // Resolve slug/id to real org
  const org = await resolvePortalOrg(orgParam)
  if (!org) {
    return NextResponse.redirect(
      `${loginUrl}?error=${encodeURIComponent('Invalid or expired link.')}`
    )
  }

  const orgId = org.id

  // Look up magic link, inside the workshop the URL names. The organisation
  // check below stays: the token is unique, so this now cannot return another
  // workshop's link, but the check costs nothing and says the rule out loud.
  const magicLink = await withTenant(orgId, (tx) =>
    tx.customerMagicLink.findFirst({
      where: { token, organizationId: orgId },
    })
  )

  if (!magicLink || magicLink.organizationId !== orgId) {
    return NextResponse.redirect(
      `${loginUrl}?error=${encodeURIComponent('Invalid or expired link.')}`
    )
  }

  if (magicLink.usedAt) {
    return NextResponse.redirect(
      `${loginUrl}?error=${encodeURIComponent('This link has already been used. Please request a new one.')}`
    )
  }

  if (new Date() > magicLink.expiresAt) {
    return NextResponse.redirect(
      `${loginUrl}?error=${encodeURIComponent('This link has expired. Please request a new one.')}`
    )
  }

  // Consume the link in the same statement that checks it is unused.
  //
  // The `usedAt` test above is a read, and two requests carrying the same
  // token both pass it before either writes -- so a link that is supposed to
  // work once worked as many times as it was replayed concurrently. Email
  // link scanners and forwarded mail make that a realistic race rather than a
  // theoretical one. `usedAt: null` in the WHERE clause moves the decision
  // into Postgres, where exactly one request can win it.
  const consumed = await withTenant(orgId, (tx) =>
    tx.customerMagicLink.updateMany({
      where: { id: magicLink.id, usedAt: null },
      data: { usedAt: new Date() },
    })
  )

  if (consumed.count === 0) {
    // Someone else consumed it between the read above and this write.
    return NextResponse.redirect(
      `${loginUrl}?error=${encodeURIComponent('This link has already been used. Please request a new one.')}`
    )
  }

  // Find customer
  const customer = await withTenant(orgId, (tx) =>
    tx.customer.findFirst({
      where: {
        email: magicLink.email,
        organizationId: orgId,
      },
      select: { id: true },
    })
  )

  if (!customer) {
    return NextResponse.redirect(
      `${loginUrl}?error=${encodeURIComponent('Customer account not found.')}`
    )
  }

  // Create session
  const sessionToken = randomBytes(32).toString('hex')
  await withTenant(orgId, (tx) =>
    tx.customerSession.create({
      data: {
        token: sessionToken,
        customerId: customer.id,
        organizationId: orgId,
        expiresAt: new Date(Date.now() + CUSTOMER_SESSION_DURATION),
      },
    })
  )

  // Set cookie and redirect to dashboard
  const response = NextResponse.redirect(`${baseUrl}/portal/${orgParam}/dashboard`)

  response.cookies.set(CUSTOMER_SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/portal',
    maxAge: CUSTOMER_SESSION_DURATION / 1000,
  })

  return response
}
