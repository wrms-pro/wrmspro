import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { checkUploadSize, validateUpload } from '@/lib/uploads'
import { writeFile, mkdir, stat } from 'fs/promises'
import path from 'path'
import crypto from 'crypto'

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
  const ctx = await getAuthContext()
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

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

  const filename = `${crypto.randomUUID()}.${check.extension}`
  const uploadDir = path.join(process.cwd(), 'data', 'uploads', ctx.organizationId, 'tire-hotel')

  await mkdir(uploadDir, { recursive: true })
  const finalPath = path.join(uploadDir, filename)
  await writeFile(finalPath, bytes)
  const written = await stat(finalPath)

  return NextResponse.json({
    url: `/api/protected/files/${ctx.organizationId}/tire-hotel/${filename}`,
    fileName: file.name,
    // The sniffed type, not the declared one.
    fileType: check.mime,
    fileSize: written.size,
  })
}
