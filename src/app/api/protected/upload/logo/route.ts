import { NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { getStorage, parseStorageUrl, storageUrl } from '@/lib/storage'
import { checkUploadSize, validateUpload } from '@/lib/uploads'
import { unlink } from 'fs/promises'
import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { resolveUploadPath } from '@/lib/resolve-upload-path'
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

    // Raster formats only. This file is served from a PUBLIC, unauthenticated
    // URL (api/public/logo/[orgId]), so an SVG accepted here would become
    // same-origin stored XSS reachable by any visitor. The extension comes from
    // the sniffed content, never from file.name or file.type -- both are
    // client-supplied.
    // Before the read, not after: arrayBuffer() costs a second full copy of the
    // body, and a file already over the limit does not need to be paid for twice.
    const oversized = checkUploadSize(file, 2 * 1024 * 1024)
    if (oversized) {
      return NextResponse.json({ error: oversized.error }, { status: oversized.status })
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const check = validateUpload(file, bytes, {
      allow: ['png', 'jpg', 'webp', 'avif'],
      maxBytes: 2 * 1024 * 1024,
    })
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: check.status })
    }

    const fileName = `${randomUUID()}.${check.extension}`
    const key = { organizationId: ctx.organizationId, category: 'logos', filename: fileName }
    await getStorage().put(key, bytes)

    const url = storageUrl(key)

    // Delete old logo file if one exists
    const oldLogo = await db.appSetting.findFirst({
      where: { organizationId: ctx.organizationId, key: 'workshop.logo' },
      select: { value: true },
    })
    if (oldLogo?.value) {
      try {
        // Through the driver, so this keeps deleting when storage moves off
        // local disk. A direct unlink would silently stop working under S3 and
        // quietly accumulate orphaned objects.
        const previousKey = parseStorageUrl(oldLogo.value)
        if (previousKey) {
          await getStorage().delete(previousKey)
        } else {
          // Legacy /uploads/<category>/<file> URL: no organisation id, so it
          // cannot be expressed as a key.
          await unlink(resolveUploadPath(oldLogo.value))
        }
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
