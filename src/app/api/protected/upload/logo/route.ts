import { NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { getStorage, storageUrl } from '@/lib/storage'
import { checkUploadSize, validateUpload } from '@/lib/uploads'
import { randomUUID } from 'crypto'
import { withTenant } from '@/lib/tenant-db'
import { apiError } from '@/lib/api-error'
import { assertDemoReadOnlyAllowed } from '@/lib/api-demo-guard'
import { deleteStoredFile } from '@/lib/storage'

export async function POST(request: Request) {
  try {
    const ctx = await getAuthContext()

    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const demoBlocked = await assertDemoReadOnlyAllowed(ctx.organizationId)
    if (demoBlocked) return demoBlocked

    // Only authorized workshop roles (owner/admin) may change company logo
    if (!ctx.isAdmin && ctx.role !== 'owner' && ctx.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const formData = await request.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // Check size limit: max 2MB
    const oversized = checkUploadSize(file, 2 * 1024 * 1024)
    if (oversized) {
      return NextResponse.json({ error: oversized.error }, { status: oversized.status })
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const check = validateUpload(file, bytes, {
      allow: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'svg'],
      maxBytes: 2 * 1024 * 1024,
    })
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: check.status })
    }

    // Server-side SVG sanitization: verify and sanitize to prevent stored XSS
    if (check.extension === 'svg') {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
      const lower = text.toLowerCase()

      if (!lower.includes('<svg')) {
        return NextResponse.json({ error: 'Invalid SVG file' }, { status: 400 })
      }

      const hasScriptTag = /<script\b/i.test(text)
      const hasClosingScript = /<\/script>/i.test(text)
      const hasEventHandler = /\bon[a-z]{3,}\s*=/i.test(text)
      const hasJavascriptUri = /javascript\s*:/i.test(text)
      const hasDangerousTags = /<(?:foreignObject|iframe|embed|object|base)\b/i.test(text)
      const hasExternalUse = /<use\b[^>]*?(?:href|xlink:href)\s*=\s*["'](?!#)[^"']+["']/i.test(text)

      if (
        hasScriptTag ||
        hasClosingScript ||
        hasEventHandler ||
        hasJavascriptUri ||
        hasDangerousTags ||
        hasExternalUse
      ) {
        return NextResponse.json(
          { error: 'SVG contains unsafe elements or scripts and was rejected' },
          { status: 400 }
        )
      }
    }

    const fileName = `${randomUUID()}.${check.extension}`
    const key = { organizationId: ctx.organizationId, category: 'logos', filename: fileName }
    await getStorage().put(key, bytes)

    const url = storageUrl(key)

    // Delete old logo file if one exists
    const oldLogo = await withTenant(ctx.organizationId, (tx) =>
      tx.appSetting.findFirst({
        where: { organizationId: ctx.organizationId, key: 'workshop.logo' },
        select: { value: true },
      })
    )
    if (oldLogo?.value) {
      try {
        // Through the driver, so this keeps deleting when storage moves off
        // local disk. A direct unlink would keep reporting success under S3
        // while deleting nothing, quietly accumulating orphaned objects.
        await deleteStoredFile(oldLogo.value)
      } catch {
        // Old file may already be gone
      }
    }

    return NextResponse.json({ url, fileName })
  } catch (error) {
    return apiError(error, {
      fallback: 'Failed to upload logo',
      context: { route: 'upload/logo' },
    })
  }
}
