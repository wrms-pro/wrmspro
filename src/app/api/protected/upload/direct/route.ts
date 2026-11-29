import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { z } from 'zod'
import { getAuthContext } from '@/lib/get-auth-context'
import { getStorage, storageUrl } from '@/lib/storage'
import { checkUploadSize, sniffFileType } from '@/lib/uploads'
import { logger } from '@/lib/logger'
import { apiError } from '@/lib/api-error'
import { assertDemoReadOnlyAllowed } from '@/lib/api-demo-guard'
import { requireActiveSubscription } from '@/lib/features'

const log = logger.child({ component: 'upload-direct' })

/**
 * Direct-to-storage upload for video.
 *
 * Video used to go through /api/protected/upload/service-files like any other
 * file. On Amplify that route runs in a Lambda whose request body is capped at
 * a few megabytes, so nearly every real video was refused before the route
 * even ran -- the browser just saw "Failed to upload" (tester report issues
 * 14 and 15). Here the application only signs a short-lived PUT URL; the bytes
 * go from the browser to the bucket, and the application then checks what
 * actually arrived before anything references it.
 *
 * Needs STORAGE_DIRECT_UPLOAD=true, an S3 driver, and a CORS rule on the
 * bucket allowing PUT from the app's origins. Without them `start` answers
 * { direct: false } and the client uses the ordinary upload route.
 */

const VIDEO_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
}
const MAX_SIZE = 500 * 1024 * 1024 // same limit as the ordinary route
const URL_LIFETIME_SECONDS = 15 * 60
const FILENAME_PATTERN = /^[0-9a-f-]{36}\.(mp4|webm|mov)$/

const startSchema = z.object({
  action: z.literal('start'),
  fileName: z.string().min(1).max(255),
  size: z.number().int().positive(),
})

const finishSchema = z.object({
  action: z.literal('finish'),
  filename: z.string().regex(FILENAME_PATTERN),
  fileName: z.string().min(1).max(255),
})

/** The first `limit` bytes of a stream, for sniffing the container. */
async function readHead(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = stream.getReader()
  const out = new Uint8Array(limit)
  let filled = 0
  try {
    while (filled < limit) {
      const { done, value } = await reader.read()
      if (done || !value) break
      const take = Math.min(value.length, limit - filled)
      out.set(value.subarray(0, take), filled)
      filled += take
    }
  } finally {
    await reader.cancel().catch(() => {
      /* already closed */
    })
  }
  return out.subarray(0, filled)
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase()
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthContext()
    if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const demoBlocked = await assertDemoReadOnlyAllowed(ctx.organizationId)
    if (demoBlocked) return demoBlocked

    await requireActiveSubscription(ctx.organizationId, 'upload files')

    const body = await request.json().catch(() => null)
    const storage = getStorage()

    if (body?.action === 'start') {
      const parsed = startSchema.safeParse(body)
      if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

      if (process.env.STORAGE_DIRECT_UPLOAD !== 'true' || !storage.signedUploadUrl) {
        return NextResponse.json({ direct: false })
      }

      const extension = extensionOf(parsed.data.fileName)
      const contentType = VIDEO_TYPES[extension]
      if (!contentType) {
        return NextResponse.json(
          { error: 'Only MP4, WebM and MOV videos are supported' },
          { status: 400 }
        )
      }
      const oversized = checkUploadSize(parsed.data, MAX_SIZE)
      if (oversized)
        return NextResponse.json({ error: oversized.error }, { status: oversized.status })

      const filename = `${crypto.randomUUID()}.${extension}`
      const uploadUrl = await storage.signedUploadUrl(
        { organizationId: ctx.organizationId, category: 'services', filename },
        contentType,
        URL_LIFETIME_SECONDS
      )
      return NextResponse.json({ direct: true, uploadUrl, contentType, filename })
    }

    if (body?.action === 'finish') {
      const parsed = finishSchema.safeParse(body)
      if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

      // The key is rebuilt from the caller's own organisation, so a finish call
      // can only ever claim an object inside that tenant's prefix.
      const key = {
        organizationId: ctx.organizationId,
        category: 'services',
        filename: parsed.data.filename,
      }
      const meta = await storage.stat(key)
      if (!meta) return NextResponse.json({ error: 'Upload not found' }, { status: 404 })

      const reject = async (error: string, status: number) => {
        await storage.delete(key).catch(() => {
          /* best effort; the object is unreferenced either way */
        })
        return NextResponse.json({ error }, { status })
      }

      if (meta.size > MAX_SIZE)
        return reject(`File must be under ${MAX_SIZE / (1024 * 1024)}MB`, 413)

      // Same rule as every other upload: the type is what the bytes say, not
      // what the name or the browser claimed.
      const head = await storage.getStream(key, { start: 0, end: 63 })
      const bytes = head ? await readHead(head.body, 64) : new Uint8Array()
      const sniffed = sniffFileType(bytes)
      const declared = extensionOf(parsed.data.filename)
      if (!sniffed || !VIDEO_TYPES[sniffed.ext]) {
        log.warn('direct upload was not a recognised video', { declared })
        return reject('Unrecognised or unsupported video format', 400)
      }
      if (sniffed.ext !== declared) {
        // The stored name decides the type the file is served with. mp4 and mov
        // share a container, so a phone's .mov that is really an mp4 (or the
        // reverse) still plays; anything else would be served mislabelled.
        const isoPair = ['mp4', 'mov'].includes(sniffed.ext) && ['mp4', 'mov'].includes(declared)
        if (!isoPair) return reject('The file does not match its extension', 400)
      }

      return NextResponse.json({
        url: storageUrl(key),
        fileName: parsed.data.fileName,
        fileType: VIDEO_TYPES[declared],
        fileSize: meta.size,
      })
    }

    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  } catch (error) {
    return apiError(error, { fallback: 'Upload failed', context: { route: 'upload/direct' } })
  }
}
