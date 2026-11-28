import { getTranslations } from 'next-intl/server'
import { withTenant } from '@/lib/tenant-db'
import { getAuthContext } from '@/lib/get-auth-context'
import { getCachedMembership } from '@/lib/cached-session'
import { hasPermission, PermissionAction, PermissionSubject } from '@/lib/permissions'
import { getOpeningHours } from '@/features/workshop-calendar/Actions/openingHoursActions'
import { listClosures } from '@/features/workshop-calendar/Actions/closureActions'
import { listAbsences } from '@/features/workshop-calendar/Actions/absenceActions'
import { getHolidaySettings } from '@/features/workshop-calendar/Actions/holidayActions'
import { defaultWeek } from '@/features/workshop-calendar/Lib/calendar'
import { OpeningHoursSettings } from './opening-hours-settings'

export default async function OpeningHoursPage() {
  const authContext = await getAuthContext()
  const isOwnerOrAdmin =
    authContext?.role === 'owner' ||
    authContext?.role === 'admin' ||
    authContext?.role === 'super_admin'

  let canEdit = isOwnerOrAdmin
  if (!isOwnerOrAdmin && authContext?.userId) {
    const membership = await getCachedMembership(authContext.userId)
    if (membership?.roleId) {
      const userPermissions = membership.customRole?.permissions ?? []
      canEdit = hasPermission(userPermissions, {
        action: PermissionAction.UPDATE,
        subject: PermissionSubject.SETTINGS,
      })
    }
  }

  const organizationId = authContext?.organizationId || ''

  const [hoursRes, closuresRes, absencesRes, holidaysRes, techs] = await Promise.all([
    getOpeningHours(),
    listClosures(),
    listAbsences(),
    getHolidaySettings(),
    organizationId
      ? withTenant(organizationId, (tx) =>
          tx.technician.findMany({
            where: { organizationId, isActive: true },
            select: { id: true, name: true },
            orderBy: { sortOrder: 'asc' },
          })
        )
      : Promise.resolve([]),
  ])

  const week = hoursRes.success && hoursRes.data ? hoursRes.data : defaultWeek()
  const closures = closuresRes.success && closuresRes.data ? closuresRes.data : []
  const absences = absencesRes.success && absencesRes.data ? absencesRes.data : []
  const holidayData = holidaysRes.success && holidaysRes.data ? holidaysRes.data : null

  const t = await getTranslations('workshopCalendar.page')

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Opening Hours & Leave</h2>
        <p className="text-sm text-muted-foreground">{t('description')}</p>
      </div>

      <OpeningHoursSettings
        week={week}
        initialClosures={closures}
        initialAbsences={absences}
        technicians={techs}
        cache={holidayData?.cache ?? null}
        holidayChoices={holidayData?.choices ?? {}}
        holidayRegions={holidayData?.regions ?? ['AU-NSW']}
        initialFeeds={holidayData?.feeds ?? []}
        closuresEnabled={holidayData?.closuresEnabled ?? true}
        canEdit={canEdit}
      />
    </div>
  )
}
