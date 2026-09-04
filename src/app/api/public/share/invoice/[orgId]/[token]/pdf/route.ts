import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { db } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { buildInvoicePdfBuffer } from '@/features/invoices/Pdf/buildInvoicePdfBuffer'
import { apiError } from '@/lib/api-error'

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

    // Look up the invoice by public share token (either new Invoice token or legacy ServiceRecord token)
    const invoice = await db.invoice.findFirst({
      where: {
        OR: [
          { publicToken: token },
          { serviceRecord: { publicToken: token } }
        ]
      },
      select: {
        serviceRecordId: true,
        organizationId: true,
      },
    })

    if (!invoice || invoice.organizationId !== orgId) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    const headerStore = await headers()
    const result = await buildInvoicePdfBuffer(invoice.serviceRecordId, headerStore.get('accept-language'))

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
