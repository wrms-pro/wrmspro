import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { withTenant } from '@/lib/tenant-db'
import { rateLimit } from '@/lib/rate-limit'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { getCustomerSession } from '@/lib/customer-session'
import { buildInvoicePdfBuffer } from '@/features/invoices/Pdf/buildInvoicePdfBuffer'

// This route lives under /portal/... (not /api/public/...) so the
// customer-session cookie — which is scoped to path "/portal" — is
// actually sent by the browser. See verify route's cookie options.

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgId: string; invoiceId: string }> }
) {
  const limited = await rateLimit(request, { limit: 20, windowMs: 60_000 })
  if (limited) return limited

  try {
    const { orgId: orgParam, invoiceId } = await params

    // Customers hit this URL directly via a download link in the portal, so
    // a redirect to the login page is friendlier than a JSON 401.
    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.redirect(new URL(`/portal/${orgParam}/auth/login`, request.url), 302)
    }

    const org = await resolvePortalOrg(orgParam)
    if (!org) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    if (org.id !== session.organizationId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    // Scoped to the session's organisation, which the check above has already
    // matched against the org in the URL. The record was fetched by id alone
    // and its organisation compared afterwards; asking inside the tenant makes
    // the id of a record in another workshop a 404 rather than a comparison
    // that has to be remembered.
    const record = await withTenant(session.organizationId, (tx) =>
      tx.serviceRecord.findFirst({
        where: { id: invoiceId, organizationId: session.organizationId },
        select: {
          id: true,
          status: true,
          customerId: true,
          vehicle: { select: { customerId: true } },
        },
      })
    )

    if (!record) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    // Which customer the record belongs to is still the caller's to check: the
    // tenant is the workshop, not the customer within it.
    const recordCustomerId = record.customerId ?? record.vehicle?.customerId ?? null
    if (recordCustomerId !== session.customerId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    // Only completed records are downloadable as invoices. Work-in-progress
    // records aren't real invoices yet (prices may still change).
    if (record.status !== 'completed') {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    const headerStore = await headers()
    const result = await buildInvoicePdfBuffer(
      session.organizationId,
      record.id,
      headerStore.get('accept-language')
    )

    if (!result) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    return new NextResponse(
      result.buffer.buffer.slice(
        result.buffer.byteOffset,
        result.buffer.byteOffset + result.buffer.byteLength
      ) as ArrayBuffer,
      {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${result.filename}"`,
          'X-Robots-Tag': 'noindex, nofollow',
        },
      }
    )
  } catch (error) {
    console.error('[Portal Invoice PDF] Error:', error)
    return NextResponse.json({ error: 'Failed to generate PDF' }, { status: 500 })
  }
}
