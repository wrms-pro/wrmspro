import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { withTenant } from '@/lib/tenant-db'
import { rateLimit } from '@/lib/rate-limit'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { buildInvoicePdfBuffer } from '@/features/invoices/Pdf/buildInvoicePdfBuffer'
import { apiError } from '@/lib/api-error'
import { findSharedDocument } from '@/lib/share-link.server'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgId: string; token: string }> }
) {
  const limited = await rateLimit(request, { limit: 20, windowMs: 60_000 })
  if (limited) return limited

  try {
    const { orgId: orgParam, token } = await params

    // Resolve slug (e.g. "egelandauto") or UUID to the real org ID
    const resolvedOrg = await resolvePortalOrg(orgParam)
    const orgId = resolvedOrg?.id ?? orgParam

    const shared = await findSharedDocument('invoice', token, orgId)
    if (!shared) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    if (!shared.open) {
      return NextResponse.json({ error: 'Share link expired' }, { status: 410 })
    }

    // Look up the invoice by public share token (either new Invoice token or
    // legacy ServiceRecord token), within the organisation the URL names. The
    // token used to be the whole of the lookup, with the organisation checked
    // afterwards; asking inside the tenant means a token belonging to another
    // workshop is simply not found.
    const invoice = await withTenant(orgId, (tx) =>
      tx.invoice.findFirst({
        where: {
          organizationId: orgId,
          OR: [{ publicToken: token }, { serviceRecord: { publicToken: token } }],
        },
        select: { serviceRecordId: true },
      })
    )

    if (!invoice) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    const headerStore = await headers()
    const result = await buildInvoicePdfBuffer(
      orgId,
      invoice.serviceRecordId,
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
    return apiError(error, {
      fallback: 'Failed to generate PDF',
      context: { route: 'share/invoice/pdf' },
    })
  }
}
