import { NextRequest, NextResponse } from 'next/server'
import { withTenant } from '@/lib/tenant-db'
import { rateLimit } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  // Generous: a share page calls this once per view, and a viewer
  // refreshing is normal. It is still a write, and the view count is
  // what the workshop reads to know the customer opened the document.
  const limited = await rateLimit(request, { limit: 60, windowMs: 60_000 })
  if (limited) return limited

  try {
    const body = await request.json()
    const { type, token, organizationId } = body

    if (!type || !token || !['quote', 'invoice'].includes(type)) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }
    if (typeof organizationId !== 'string' || !organizationId) {
      // The share link names the workshop in its own URL, and the token is
      // checked inside it. Without one there is nothing for the row-level
      // policies to compare against and the lookup would match nothing.
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }

    if (type === 'quote') {
      // Look up and count in one transaction. Two tabs opening the same link
      // both found the row and both incremented from the value they read.
      const found = await withTenant(organizationId, async (tx) => {
        const quote = await tx.quote.findFirst({
          where: { publicToken: token, organizationId },
          select: { id: true },
        })
        if (!quote) return false
        await tx.quote.update({
          where: { id: quote.id },
          data: {
            viewCount: { increment: 1 },
            lastViewedAt: new Date(),
          },
        })
        return true
      })
      if (!found) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 })
      }
    } else {
      // Same shape as the quote branch above.
      const found = await withTenant(organizationId, async (tx) => {
        const record = await tx.serviceRecord.findFirst({
          where: { publicToken: token, organizationId },
          select: { id: true },
        })
        if (!record) return false
        await tx.serviceRecord.update({
          where: { id: record.id },
          data: {
            viewCount: { increment: 1 },
            lastViewedAt: new Date(),
          },
        })
        return true
      })
      if (!found) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 })
      }
    }

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
