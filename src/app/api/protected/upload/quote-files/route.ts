import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { validateUpload } from '@/lib/uploads'
import { writeFile, mkdir } from 'fs/promises'
import path from 'path'
import crypto from 'crypto'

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

    const bytes = new Uint8Array(await file.arrayBuffer())
    const check = validateUpload(file, bytes, { allow: ALLOWED_EXTENSIONS, maxBytes: MAX_SIZE })
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: check.status })
    }

    const filename = `${crypto.randomUUID()}.${check.extension}`
    const uploadDir = path.join(process.cwd(), 'data', 'uploads', ctx.organizationId, 'quotes')

    await mkdir(uploadDir, { recursive: true })

    await writeFile(path.join(uploadDir, filename), bytes)

    return NextResponse.json({
      url: `/api/protected/files/${ctx.organizationId}/quotes/${filename}`,
      fileName: file.name,
      // The sniffed type, not the declared one: a file that lied about
      // itself should not have that lie stored as its metadata.
      fileType: check.mime,
      fileSize: file.size,
    })
  } catch (error) {
    console.error('[Upload/QuoteFiles] Error:', error)
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
  }
}
