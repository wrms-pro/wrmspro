import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { checkUploadSize, validateUpload } from '@/lib/uploads'
import { getStorage, storageUrl } from '@/lib/storage'
import crypto from 'crypto'
import { apiError } from '@/lib/api-error'
import { assertDemoReadOnlyAllowed } from '@/lib/api-demo-guard'
import { requireActiveSubscription } from '@/lib/features'

/**
 * Photos and documents held against a stored tire set.
 *
 * Images because that is the point, a kerbed rim is easier to show than to
 * describe, and PDFs because a damage report or a signed storage agreement
 * belongs with the tires it is about. Video is deliberately not accepted: it
 * cannot be embedded in an invoice, which is where these end up.
 */
const ALLOWED_EXTENSIONS = ['png', 'jpg', 'webp', 'avif', 'pdf']

/** Generous for a phone photo, small enough that an invoice stays emailable. */
const MAX_SIZE = 15 * 1024 * 1024

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthContext()
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const demoBlocked = await assertDemoReadOnlyAllowed(ctx.organizationId)
    if (demoBlocked) return demoBlocked

    await requireActiveSubscription(ctx.organizationId, 'upload files')

    const formData = await request.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // A generated name, never the uploaded one: a file called ../../server.key
    // must not be able to decide where it lands. The extension comes from the
    // file's own bytes, so it cannot lie about what it is either.
    // Before the read, not after: arrayBuffer() costs a second full copy of the
    // body, and a file already over the limit does not need to be paid for twice.
    const oversized = checkUploadSize(file, MAX_SIZE)
    if (oversized) {
      return NextResponse.json({ error: oversized.error }, { status: oversized.status })
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const check = validateUpload(file, bytes, { allow: ALLOWED_EXTENSIONS, maxBytes: MAX_SIZE })
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: check.status })
    }

    /**
     * Through the storage driver, not `fs.writeFile`.
     *
     * This route wrote straight to `data/uploads/...` on local disk while
     * `api/protected/files/[...path]` reads through `getStorage()`. With
     * STORAGE_DRIVER=s3 the two never met: the upload reported success, the URL
     * was saved, and every request for it 404'd against a bucket that had never
     * been written to -- an upload that "worked" and an image that was always
     * broken. On Lambda it fails a second way, because the container's disk is
     * discarded at the end of the invocation.
     */
    const key = {
      organizationId: ctx.organizationId,
      category: 'tire-hotel',
      filename: `${crypto.randomUUID()}.${check.extension}`,
    }
    await getStorage().put(key, bytes)

    return NextResponse.json({
      url: storageUrl(key),
      fileName: file.name,
      // The sniffed type, not the declared one.
      fileType: check.mime,
      fileSize: bytes.length,
    })
  } catch (error) {
    return apiError(error, { fallback: 'Upload failed', context: { route: 'upload/tire-hotel' } })
  }
}
