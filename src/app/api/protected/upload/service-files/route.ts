import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { checkUploadSize, validateUpload } from '@/lib/uploads'
import { writeFile, mkdir, unlink, stat } from 'fs/promises'
import path from 'path'
import crypto from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

// Extensions, not client-declared MIME types. Documents (pdf/csv/txt) are
// still accepted but fileResponseHeaders serves them as attachments, so they
// cannot render as a page on our origin.
const ALLOWED_EXTENSIONS = ['png', 'jpg', 'webp', 'pdf', 'csv', 'txt', 'mp4', 'webm', 'mov']

const MAX_SIZE = 500 * 1024 * 1024 // 500MB
const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov']

async function compressVideo(inputPath: string, outputPath: string): Promise<boolean> {
  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-i',
        inputPath,
        '-vf',
        'scale=-2:720', // Scale to 720p, keep aspect ratio
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '28', // Good quality/size balance
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart', // Web-optimized
        '-y', // Overwrite
        outputPath,
      ],
      { timeout: 300000 }
    ) // 5 min timeout
    return true
  } catch {
    return false
  }
}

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

  // Video is decided by the sniffed format, not the declared type: compression
  // reads the file, so mislabelling it would hand ffmpeg something it was not
  // told to expect.
  const isVideo = VIDEO_EXTENSIONS.includes(check.extension)
  const filename = `${crypto.randomUUID()}.${isVideo ? 'mp4' : check.extension}`
  const uploadDir = path.join(process.cwd(), 'data', 'uploads', ctx.organizationId, 'services')

  await mkdir(uploadDir, { recursive: true })

  const finalPath = path.join(uploadDir, filename)

  if (isVideo) {
    // Write original to temp file, compress, then clean up
    const tempFilename = `${crypto.randomUUID()}_orig.${check.extension}`
    const tempPath = path.join(uploadDir, tempFilename)
    await writeFile(tempPath, bytes)

    const compressed = await compressVideo(tempPath, finalPath)
    await unlink(tempPath).catch(() => {
      /* temp file cleanup */
    })

    if (!compressed) {
      // Fallback: save original as-is
      await writeFile(finalPath, bytes)
    }
  } else {
    await writeFile(finalPath, bytes)
  }

  const finalStat = await stat(finalPath)

  return NextResponse.json({
    url: `/api/protected/files/${ctx.organizationId}/services/${filename}`,
    fileName: file.name,
    fileType: isVideo ? 'video/mp4' : check.mime,
    fileSize: finalStat.size,
  })
}
