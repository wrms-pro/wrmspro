import { NextResponse } from 'next/server'
import { withTenant } from '@/lib/tenant-db'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { fileResponseHeaders } from '@/lib/uploads'
import { getStorage } from '@/lib/storage'

export async function GET(_request: Request, { params }: { params: Promise<{ orgId: string }> }) {
  const { orgId: orgParam } = await params

  // Accept either slug or UUID
  const resolvedOrg = await resolvePortalOrg(orgParam)
  const orgId = resolvedOrg?.id ?? orgParam

  const setting = await withTenant(orgId, (tx) =>
    tx.appSetting.findUnique({
      where: {
        organizationId_key: {
          organizationId: orgId,
          key: SETTING_KEYS.PORTAL_BACKGROUND_IMAGE,
        },
      },
      select: { value: true },
    })
  )

  if (!setting?.value) {
    return NextResponse.json({ error: 'No background' }, { status: 404 })
  }

  const urlParts = setting.value.split('/')
  const filename = urlParts[urlParts.length - 1]

  if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return NextResponse.json({ error: 'Invalid' }, { status: 400 })
  }

  const stored = await getStorage().get({ organizationId: orgId, category: 'portal', filename })
  if (!stored) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  return new NextResponse(Buffer.from(stored.bytes), {
    headers: {
      ...fileResponseHeaders(filename, { cache: 'public, max-age=3600' }),
    },
  })
}
