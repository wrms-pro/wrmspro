import { NextRequest, NextResponse } from 'next/server'
import { getCachedMembership } from '@/lib/cached-session'
import { getAuthContext } from '@/lib/get-auth-context'
import {
  PermissionAction,
  type PermissionInput,
  PermissionSubject,
  resolveAuthorization,
} from '@/lib/permissions'
import { getStorage } from '@/lib/storage'
import { fileResponseHeaders } from '@/lib/uploads'

/**
 * Every folder the upload routes write into, and the permission needed to read
 * from it. A folder missing here serves 400 for a file that uploaded perfectly
 * well, which reads as a broken image rather than as a misconfiguration.
 *
 * `null` means "any member of the organisation". It is used only for branding,
 * which is deliberately not gated: the customer portal renders a workshop's
 * logo and background to people who are not signed in at all.
 */
const CATEGORY_PERMISSION: Record<string, PermissionInput | null> = {
  vehicles: { action: PermissionAction.READ, subject: PermissionSubject.VEHICLES },
  services: { action: PermissionAction.READ, subject: PermissionSubject.SERVICES },
  quotes: { action: PermissionAction.READ, subject: PermissionSubject.QUOTES },
  inventory: { action: PermissionAction.READ, subject: PermissionSubject.INVENTORY },
  'tire-hotel': { action: PermissionAction.READ, subject: PermissionSubject.TIRE_HOTEL },
  logos: null,
  portal: null,
}

type FileCategory = keyof typeof CATEGORY_PERMISSION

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

  if (!(category in CATEGORY_PERMISSION)) {
    return NextResponse.json({ error: 'Invalid category' }, { status: 400 })
  }

  // Belonging to the organisation was the only check here. That let any member
  // fetch any file in it: a mechanic with no quotes permission could open a
  // quote attachment, and someone with no customer access could open a
  // customer document, given the URL.
  //
  // Files inherit the permission of the thing they belong to. Branding is the
  // exception -- logos and portal backgrounds are shown to customers who are
  // not logged in at all, so gating them behind a staff permission would break
  // the portal for everyone.
  const required = CATEGORY_PERMISSION[category as FileCategory]
  if (required) {
    const membership = await getCachedMembership(ctx.userId)
    const decision = resolveAuthorization(membership, [required], {
      isSuperAdmin: ctx.isSuperAdmin,
    })
    if (!decision.allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  // Prevent directory traversal
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return NextResponse.json({ error: 'Invalid filename' }, { status: 400 })
  }

  const stored = await getStorage().get({ organizationId: orgId, category, filename })
  if (!stored) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  return new NextResponse(Buffer.from(stored.bytes), {
    headers: {
      ...fileResponseHeaders(filename, { cache: 'private, max-age=31536000, immutable' }),
    },
  })
}
