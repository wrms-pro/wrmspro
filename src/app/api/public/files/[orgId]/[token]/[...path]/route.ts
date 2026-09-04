import { NextRequest, NextResponse } from 'next/server'
import { withTenant } from '@/lib/tenant-db'
import { fileResponseHeaders } from '@/lib/uploads'
import { getStorage } from '@/lib/storage'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ orgId: string; token: string; path: string[] }> }
) {
  const { orgId, token, path: segments } = await params

  // Expected: [category, filename]
  if (segments.length !== 2) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
  }

  const [category, filename] = segments

  const allowedCategories = ['vehicles', 'inventory', 'services', 'logos', 'quotes']
  if (!allowedCategories.includes(category)) {
    return NextResponse.json({ error: 'Invalid category' }, { status: 400 })
  }

  // Prevent directory traversal
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return NextResponse.json({ error: 'Invalid filename' }, { status: 400 })
  }

  // The workshop comes from the URL, and the token is then checked inside it.
  //
  // These four lookups used to run without one, because the token was the only
  // thing known and finding the organisation was their whole purpose. That
  // cannot survive the row-level policies: with no organisation declared there
  // is nothing for them to compare against, all four match nothing, and every
  // image and attachment on every share page returns 404 -- silently, because
  // a read matching nothing is not an error.
  //
  // Every page that builds these links already has the workshop in its own
  // route, so it travels in the URL now. Nothing durable pointed at the old
  // shape: the links are built server-side at render time, so no email or PDF
  // in a customer's inbox breaks.
  const belongs = await withTenant(orgId, async (tx) => {
    const where = { publicToken: token, organizationId: orgId }
    if (await tx.serviceRecord.findFirst({ where, select: { id: true } })) return true
    if (await tx.quote.findFirst({ where, select: { id: true } })) return true
    if (await tx.inspection.findFirst({ where, select: { id: true } })) return true
    if (await tx.statusReport.findFirst({ where, select: { id: true } })) return true
    return false
  })

  if (!belongs) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const stored = await getStorage().get({ organizationId: orgId, category, filename })
  if (!stored) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  return new NextResponse(Buffer.from(stored.bytes), {
    headers: {
      ...fileResponseHeaders(filename, { cache: 'public, max-age=31536000, immutable' }),
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
