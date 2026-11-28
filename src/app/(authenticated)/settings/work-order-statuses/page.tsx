import { getTranslations } from 'next-intl/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { listWorkOrderStatuses } from '@/features/work-order-statuses/Actions/workOrderStatusActions'
import { WorkOrderStatusSettings } from '@/features/work-order-statuses/Components/WorkOrderStatusSettings'
import { getCachedMembership } from '@/lib/cached-session'
import { hasPermission, PermissionAction, PermissionSubject } from '@/lib/permissions'

export default async function WorkOrderStatusesPage() {
  const authContext = await getAuthContext()
  const isOwnerOrAdmin =
    authContext?.role === 'owner' ||
    authContext?.role === 'admin' ||
    authContext?.role === 'super_admin'

  let canManage = isOwnerOrAdmin
  if (!isOwnerOrAdmin && authContext?.userId) {
    const membership = await getCachedMembership(authContext.userId)
    if (membership?.roleId) {
      const userPermissions = membership.customRole?.permissions ?? []
      canManage = hasPermission(userPermissions, {
        action: PermissionAction.UPDATE,
        subject: PermissionSubject.SETTINGS,
      })
    }
  }

  const result = await listWorkOrderStatuses()
  const statuses = result.success && result.data ? result.data : []
  const t = await getTranslations('settings.workOrderStatuses')

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">{t('title')}</h2>
        <p className="text-sm text-muted-foreground">{t('description')}</p>
      </div>

      <WorkOrderStatusSettings initialStatuses={statuses} canManage={canManage} />
    </div>
  )
}
