import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { readFile, stat } from 'fs/promises'
import path from 'path'
import { fileResponseHeaders } from '@/lib/uploads'

export async function GET() {
  const logoSetting = await db.appSetting.findFirst({
    where: { key: 'workshop.logo' },
    select: { value: true, organizationId: true },
  })

  if (!logoSetting?.value || !logoSetting.organizationId) {
    return NextResponse.json({ error: 'No logo' }, { status: 404 })
  }

  // Extract filename from stored URL like /api/protected/files/orgId/logos/filename
  const urlParts = logoSetting.value.split('/')
  const filename = urlParts[urlParts.length - 1]

  if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return NextResponse.json({ error: 'Invalid' }, { status: 400 })
  }

  const filePath = path.join(
    process.cwd(),
    'data',
    'uploads',
    logoSetting.organizationId,
    'logos',
    filename
  )

  try {
    await stat(filePath)
  } catch {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const buffer = await readFile(filePath)
  return new NextResponse(buffer, {
    headers: {
      ...fileResponseHeaders(filename, { cache: 'public, max-age=3600' }),
    },
  })
}
