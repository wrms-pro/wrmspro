import { NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { validateUpload } from '@/lib/uploads'
import { writeFile, mkdir, unlink } from 'fs/promises'
import path from 'path'
import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { resolveUploadPath } from '@/lib/resolve-upload-path'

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
    const bytes = new Uint8Array(await file.arrayBuffer())
    const check = validateUpload(file, bytes, {
      allow: ['png', 'jpg', 'webp', 'avif'],
      maxBytes: 2 * 1024 * 1024,
    })
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: check.status })
    }

    const fileName = `${randomUUID()}.${check.extension}`
    const uploadDir = path.join(process.cwd(), 'data', 'uploads', ctx.organizationId, 'logos')

    await mkdir(uploadDir, { recursive: true })

    await writeFile(path.join(uploadDir, fileName), bytes)

    const url = `/api/protected/files/${ctx.organizationId}/logos/${fileName}`

    // Delete old logo file if one exists
    const oldLogo = await db.appSetting.findFirst({
      where: { organizationId: ctx.organizationId, key: 'workshop.logo' },
      select: { value: true },
    })
    if (oldLogo?.value) {
      try {
        await unlink(resolveUploadPath(oldLogo.value))
      } catch {
        // Old file may already be gone
      }
    }

    return NextResponse.json({ url, fileName })
  } catch (error) {
    console.error('[Logo Upload] Error:', error)
    return NextResponse.json({ error: 'Failed to upload logo' }, { status: 500 })
  }
}
