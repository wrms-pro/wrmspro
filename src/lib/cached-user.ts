import { cache } from 'react'
import { db } from '@/lib/db'

/**
 * The account flags every authorisation path reads, once per request.
 *
 * `withAuth`, `getAuthContext` and `getLayoutData` each ran their own
 * `db.user.findUnique` for `isSuperAdmin`. A page that renders seventeen
 * server actions -- the dashboard does -- therefore asked the database the
 * same question seventeen times per render. React's `cache()` is scoped to
 * the request, so this still re-reads on every request: revoking super admin,
 * like every other authorisation change, is effective on the next call. See
 * src/__tests__/lib/authorization-is-re-read.test.ts for the property this
 * must keep.
 */
export const getCachedUserFlags = cache(async (userId: string) =>
  db.user.findUnique({
    where: { id: userId },
    select: { isSuperAdmin: true, emailVerified: true, lastSeenVersion: true },
  })
)
