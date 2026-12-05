import { NextResponse } from 'next/server'
import { isDemoOrgOrMode } from '@/lib/demo'
import {
  clearBlogAutomationApiKey,
  getBlogAutomationSettings,
  previewAiBlogPost,
  retryFailedBlogAutomationJob,
  saveBlogAutomationSettings,
  generateAndPublishBlogPostNow,
} from '@/features/blog/Actions/blogAutomationActions'
import { requirePlatformBlogAutomationAdmin } from '@/features/blog/Lib/blogAdminAuth'
import type { BlogAutomationSettingsInput } from '@/features/blog/Schema/blogAutomationSchema'

export const dynamic = 'force-dynamic'

/**
 * Admin-only REST API for AI Blog Automation configuration, preview, manual publishing,
 * and failed-job retry. Strictly rejects anonymous (401), Customer, Staff, Workshop Owner,
 * and Blogger roles (403).
 */
export async function GET() {
  const authz = await requirePlatformBlogAutomationAdmin()
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status })
  }

  const res = await getBlogAutomationSettings()
  if (!res.success || !res.data) {
    return NextResponse.json(
      { error: res.error || 'Failed to load blog automation configuration' },
      { status: res.code === 'AUTHORIZATION_ERROR' ? 403 : 500 }
    )
  }

  return NextResponse.json({ success: true, data: res.data })
}

export async function PUT(request: Request) {
  const authz = await requirePlatformBlogAutomationAdmin()
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status })
  }

  if (isDemoOrgOrMode(authz.ctx.organizationId)) {
    return NextResponse.json(
      { error: 'Demo environments cannot modify AI blog credentials.' },
      { status: 403 }
    )
  }

  let body: BlogAutomationSettingsInput & { clearApiKey?: boolean }
  try {
    body = (await request.json()) as BlogAutomationSettingsInput & { clearApiKey?: boolean }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 })
  }

  if (body.clearApiKey && Object.keys(body).length === 1) {
    const cleared = await clearBlogAutomationApiKey()
    if (!cleared.success) {
      return NextResponse.json(
        { error: cleared.error || 'Failed to clear API key' },
        { status: cleared.code === 'AUTHORIZATION_ERROR' ? 403 : 400 }
      )
    }
    return NextResponse.json({ success: true, cleared: true })
  }

  const res = await saveBlogAutomationSettings(body)
  if (!res.success) {
    return NextResponse.json(
      { error: res.error || 'Failed to save blog automation settings' },
      { status: res.code === 'AUTHORIZATION_ERROR' ? 403 : 400 }
    )
  }

  return NextResponse.json({ success: true, data: res.data })
}

export async function POST(request: Request) {
  const authz = await requirePlatformBlogAutomationAdmin()
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status })
  }

  if (isDemoOrgOrMode(authz.ctx.organizationId)) {
    return NextResponse.json(
      { error: 'Demo environments cannot trigger external AI generation.' },
      { status: 403 }
    )
  }

  let body: { action?: 'preview' | 'publish_now' | 'retry_daily' } = {}
  try {
    body = (await request.json()) as { action?: 'preview' | 'publish_now' | 'retry_daily' }
  } catch {
    body = {}
  }

  const action = body.action || 'publish_now'
  const statusForCode = (code?: string, errorCode?: string) => {
    if (code === 'AUTHORIZATION_ERROR') return 403
    if (
      code === 'RATE_LIMITED' ||
      errorCode === 'WRMS_PRO_ERR_429_OPENAI' ||
      errorCode === 'WRMS_PRO_ERR_429_INTERNAL'
    ) {
      return 429
    }
    return 400
  }

  if (action === 'preview') {
    const previewRes = await previewAiBlogPost()
    if (!previewRes.success || !previewRes.data) {
      return NextResponse.json(
        {
          error: previewRes.error || 'Preview generation failed',
          code: previewRes.errorCode ?? previewRes.code,
        },
        { status: statusForCode(previewRes.code, previewRes.errorCode) }
      )
    }
    return NextResponse.json({ success: true, preview: previewRes.data })
  }

  const pubRes =
    action === 'retry_daily'
      ? await retryFailedBlogAutomationJob()
      : await generateAndPublishBlogPostNow('manual')

  if (!pubRes.success || !pubRes.data) {
    return NextResponse.json(
      {
        error: pubRes.error || 'Publish trigger failed',
        code: pubRes.errorCode ?? pubRes.code,
      },
      { status: statusForCode(pubRes.code, pubRes.errorCode) }
    )
  }

  return NextResponse.json({ success: true, data: pubRes.data })
}
