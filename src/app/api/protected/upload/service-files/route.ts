import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { checkUploadSize, validateUpload } from '@/lib/uploads'
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import { getStorage, storageUrl } from '@/lib/storage'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { logger } from '@/lib/logger'
import { apiError } from '@/lib/api-error'
import { assertDemoReadOnlyAllowed } from '@/lib/api-demo-guard'
import { requireActiveSubscription } from '@/lib/features'

const execFileAsync = promisify(execFile)
const log = logger.child({ component: 'upload-service-files' })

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

    /**
     * Stored through the driver, not written to `data/uploads` directly.
     *
     * This route wrote to local disk while `api/protected/files/[...path]`
     * reads through `getStorage()`. Under STORAGE_DRIVER=s3 the upload reported
     * success and every later request for the file 404'd against a bucket it
     * had never been written to -- the attachment "uploaded" and then showed as
     * a broken image forever. Serverless makes it worse again: the container's
     * disk does not survive the invocation.
     */
    let stored = bytes
    let transcoded = false

    if (isVideo) {
      // ffmpeg needs real paths on both ends, so compression still happens on
      // disk -- but in the OS temp directory, which is scratch space, rather
      // than in the upload tree that used to double as the store. The result is
      // read back and handed to the driver like anything else.
      const workDir = await mkdtemp(path.join(os.tmpdir(), 'wrms-video-'))
      try {
        const inputPath = path.join(workDir, `input.${check.extension}`)
        const outputPath = path.join(workDir, 'output.mp4')
        await writeFile(inputPath, bytes)

        if (await compressVideo(inputPath, outputPath)) {
          stored = new Uint8Array(await readFile(outputPath))
          transcoded = true
        } else {
          // Seen when the runtime has no ffmpeg binary at all (the Amplify
          // Lambda does not ship one), not only on a bad file.
          log.warn('video transcode failed; storing the original', { extension: check.extension })
        }
        // Compression failing is not an upload failing: the original is still a
        // playable file, so it is stored as-is -- under its own extension and
        // type. It used to be named .mp4 and served as video/mp4 whatever it
        // was, so a .mov or .webm that could not be transcoded was handed to the
        // browser mislabelled and would not play (tester report issue 21).
      } finally {
        await rm(workDir, { recursive: true, force: true }).catch(() => {
          /* scratch directory cleanup */
        })
      }
    }

    const extension = transcoded ? 'mp4' : check.extension
    const mime = transcoded ? 'video/mp4' : check.mime
    const key = {
      organizationId: ctx.organizationId,
      category: 'services',
      filename: `${crypto.randomUUID()}.${extension}`,
    }

    await getStorage().put(key, stored, mime)

    return NextResponse.json({
      url: storageUrl(key),
      fileName: file.name,
      fileType: mime,
      fileSize: stored.length,
    })
  } catch (error) {
    return apiError(error, {
      fallback: 'Upload failed',
      context: { route: 'upload/service-files' },
    })
  }
}
