import { NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { getStorage, parseStorageUrl, storageUrl } from '@/lib/storage'
import { checkUploadSize, validateUpload } from '@/lib/uploads'
import { unlink } from 'fs/promises'
import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { resolveUploadPath } from '@/lib/resolve-upload-path'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { apiError } from '@/lib/api-error'

export async function POST(request: Request) {
  try {
    const ctx = await getAuthContext()

    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const formData = await request.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // Raster formats only, and identified by content. Like the logo, this is
    // served from a public unauthenticated URL (api/public/portal-bg/[orgId]).
    // Backgrounds are allowed to be larger than logos.
    // Before the read, not after: arrayBuffer() costs a second full copy of the
    // body, and a file already over the limit does not need to be paid for twice.
    const oversized = checkUploadSize(file, 8 * 1024 * 1024)
    if (oversized) {
      return NextResponse.json({ error: oversized.error }, { status: oversized.status })
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const check = validateUpload(file, bytes, {
      allow: ['png', 'jpg', 'webp', 'avif'],
      maxBytes: 8 * 1024 * 1024,
    })
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: check.status })
    }

    const fileName = `${randomUUID()}.${check.extension}`
    const key = { organizationId: ctx.organizationId, category: 'portal', filename: fileName }
    await getStorage().put(key, bytes)

    const url = storageUrl(key)

    // Delete the previous background image if one exists.
    const previous = await db.appSetting.findFirst({
      where: {
        organizationId: ctx.organizationId,
        key: SETTING_KEYS.PORTAL_BACKGROUND_IMAGE,
      },
      select: { value: true },
    })
    if (previous?.value) {
      try {
        // Through the driver, so this keeps deleting when storage moves off
        // local disk. A direct unlink would silently stop working under S3 and
        // quietly accumulate orphaned objects.
        const previousKey = parseStorageUrl(previous.value)
        if (previousKey) {
          await getStorage().delete(previousKey)
        } else {
          // Legacy /uploads/<category>/<file> URL: no organisation id, so it
          // cannot be expressed as a key.
          await unlink(resolveUploadPath(previous.value))
        }
      } catch {
        // File may already be gone — best effort.
      }
    }

    return NextResponse.json({ url, fileName })
  } catch (error) {
    return apiError(error, {
      fallback: 'Failed to upload background',
      context: { route: 'upload/portal-background' },
    })
  }
}
