import { type NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api-error'
import { assertDemoReadOnlyAllowed } from '@/lib/api-demo-guard'
import { getAuthContext } from '@/lib/get-auth-context'
import { receiveUpload } from '@/lib/uploads'

const POLICY = { allow: ['png', 'jpg', 'webp', 'avif'], maxBytes: 5 * 1024 * 1024 }

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthContext()
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const demoBlocked = await assertDemoReadOnlyAllowed(ctx.organizationId)
    if (demoBlocked) return demoBlocked

    const stored = await receiveUpload(request, {
      ...POLICY,
      organizationId: ctx.organizationId,
      category: 'inventory',
    })
    if (!stored.ok) {
      return NextResponse.json({ error: stored.error }, { status: stored.status })
    }

    return NextResponse.json({ url: stored.url })
  } catch (error) {
    return apiError(error, { fallback: 'Upload failed', context: { route: 'upload/inventory' } })
  }
}
