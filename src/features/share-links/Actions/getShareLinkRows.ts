/* Ported & adapted for WRMS Pro from TorqVoice (Elastic License 2.0) */
'use server'

import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { type ActionResult, withAuth } from '@/lib/with-auth'
import {
  listShareLinks,
  type ShareLinkFilters,
  type ShareLinkPage,
} from '../Lib/listShareLinks.server'

const DEFAULT_FILTERS: ShareLinkFilters = {
  status: 'active',
  kind: 'all',
  search: '',
}

export async function getShareLinkRows(
  filters: Partial<ShareLinkFilters> & { page?: number; pageSize?: number } = {}
): Promise<ActionResult<ShareLinkPage>> {
  return withAuth(
    async ({ organizationId }) => {
      return listShareLinks(organizationId, {
        status: filters.status ?? DEFAULT_FILTERS.status,
        kind: filters.kind ?? DEFAULT_FILTERS.kind,
        search: filters.search ?? DEFAULT_FILTERS.search,
        page: filters.page ?? 1,
        pageSize: filters.pageSize ?? 50,
      })
    },
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}
