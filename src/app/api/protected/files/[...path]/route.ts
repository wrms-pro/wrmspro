import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { readFile, stat } from 'fs/promises'
import path from 'path'
import { fileResponseHeaders } from '@/lib/uploads'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const ctx = await getAuthContext()
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const segments = await params
  // Expected: [orgId, category, filename]
  if (segments.path.length !== 3) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
  }

  const [orgId, category, filename] = segments.path

  // Verify user belongs to the requested org
  if (orgId !== ctx.organizationId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Every folder the upload routes write into. A folder missing here serves
  // 400 for a file that uploaded perfectly well, which reads as a broken
  // image rather than as a misconfiguration.
  const allowedCategories = [
    'vehicles',
    'inventory',
    'services',
    'logos',
    'quotes',
    'portal',
    'tire-hotel',
  ]
  if (!allowedCategories.includes(category)) {
    return NextResponse.json({ error: 'Invalid category' }, { status: 400 })
  }

  // Prevent directory traversal
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return NextResponse.json({ error: 'Invalid filename' }, { status: 400 })
  }

  const filePath = path.join(process.cwd(), 'data', 'uploads', orgId, category, filename)

  try {
    await stat(filePath)
  } catch {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const buffer = await readFile(filePath)
  return new NextResponse(buffer, {
    headers: {
      ...fileResponseHeaders(filename, { cache: 'private, max-age=31536000, immutable' }),
    },
  })
}
