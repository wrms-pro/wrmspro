import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { validateUpload } from '@/lib/uploads'
import { writeFile, mkdir } from 'fs/promises'
import path from 'path'
import crypto from 'crypto'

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
    const check = validateUpload(file, bytes, {
      allow: ['png', 'jpg', 'webp', 'avif'],
      maxBytes: 5 * 1024 * 1024,
    })
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: check.status })
    }

    const filename = `${crypto.randomUUID()}.${check.extension}`
    const uploadDir = path.join(process.cwd(), 'data', 'uploads', ctx.organizationId, 'inventory')

    await mkdir(uploadDir, { recursive: true })

    await writeFile(path.join(uploadDir, filename), bytes)

    return NextResponse.json({
      url: `/api/protected/files/${ctx.organizationId}/inventory/${filename}`,
    })
  } catch (error) {
    console.error('[Upload/Inventory] Error:', error)
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
  }
}
