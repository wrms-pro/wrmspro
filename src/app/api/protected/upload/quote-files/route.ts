import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { getStorage, storageUrl } from '@/lib/storage'
import { checkUploadSize, validateUpload } from '@/lib/uploads'
import crypto from 'crypto'
import { apiError } from '@/lib/api-error'

// Extensions, not client-declared MIME types: file.type is whatever the
// browser was told to send. Documents (pdf/csv/txt) are still accepted, but
// fileResponseHeaders serves them as attachments so they cannot render as a
// page on our origin.
const ALLOWED_EXTENSIONS = ['png', 'jpg', 'webp', 'pdf', 'csv', 'txt', 'mp4', 'webm', 'mov']

const MAX_SIZE = 10 * 1024 * 1024 // 10MB

export async function POST(request: NextRequest) {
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

    const filename = `${crypto.randomUUID()}.${check.extension}`
    const key = { organizationId: ctx.organizationId, category: 'quotes', filename: filename }
    await getStorage().put(key, bytes)

    return NextResponse.json({
      url: storageUrl(key),
      fileName: file.name,
      // The sniffed type, not the declared one: a file that lied about
      // itself should not have that lie stored as its metadata.
      fileType: check.mime,
      fileSize: file.size,
    })
  } catch (error) {
    return apiError(error, {
      fallback: 'Upload failed',
      context: { route: 'upload/quote-files' },
    })
  }
}
