import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { fileResponseHeaders } from '@/lib/uploads'
import { getStorage } from '@/lib/storage'
import { isCloudMode } from '@/lib/features'

export async function GET() {
  if (isCloudMode()) {
    return NextResponse.json({ error: 'No logo' }, { status: 404 })
  }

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

  const stored = await getStorage().get({
    organizationId: logoSetting.organizationId,
    category: 'logos',
    filename,
  })

  if (!stored) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  return new NextResponse(Buffer.from(stored.bytes), {
    headers: {
      ...fileResponseHeaders(filename, { cache: 'public, max-age=3600' }),
    },
  })
}
