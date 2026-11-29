import { type NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api-error'
import { assertDemoReadOnlyAllowed } from '@/lib/api-demo-guard'
import { getAuthContext } from '@/lib/get-auth-context'
import { receiveUpload } from '@/lib/uploads'

// Extensions, not client-declared MIME types: file.type is whatever the
// browser was told to send. Documents (pdf/csv/txt) are still accepted, but
// fileResponseHeaders serves them as attachments so they cannot render as a
// page on our origin.
const POLICY = {
  allow: [
    'png',
    'jpg',
    'webp',
    'avif',
    'gif',
    'pdf',
    'csv',
    'txt',
    // A quote is attached to real paperwork: a supplier's Word quotation, a
    // parts spreadsheet. Images were accepted and documents were not, which
    // made the attach button look broken for exactly the files it exists for.
    'docx',
    'xlsx',
    'pptx',
    'doc',
    'xls',
    'ppt',
    'mp4',
    'webm',
    'mov',
  ],
  maxBytes: 10 * 1024 * 1024,
}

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
      category: 'quotes',
    })
    if (!stored.ok) {
      return NextResponse.json({ error: stored.error }, { status: stored.status })
    }

    return NextResponse.json({
      url: stored.url,
      fileName: stored.file.name,
      // The sniffed type, not the declared one: a file that lied about itself
      // should not have that lie stored as its metadata.
      fileType: stored.mime,
      fileSize: stored.file.size,
    })
  } catch (error) {
    return apiError(error, { fallback: 'Upload failed', context: { route: 'upload/quote-files' } })
  }
}
