import { getSettings } from '@/features/settings/Actions/settingsActions'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { getTechnicians } from '@/features/workboard/Actions/technicianActions'
import { InspectionRemindersSettings } from './inspection-reminders-settings'

export default async function InspectionRemindersSettingsPage() {
  const [result, techResult] = await Promise.all([
    getSettings([
      SETTING_KEYS.INSPECTION_REMINDERS_ENABLED,
      SETTING_KEYS.INSPECTION_REMINDERS_LEAD_DAYS,
      SETTING_KEYS.INSPECTION_REMINDERS_DIRECT_BOOKING,
      SETTING_KEYS.INSPECTION_REMINDERS_DURATION_MINUTES,
      SETTING_KEYS.INSPECTION_REMINDERS_NOTICE_HOURS,
      SETTING_KEYS.INSPECTION_REMINDERS_WINDOW_DAYS,
      SETTING_KEYS.INSPECTION_REMINDERS_EXPIRY_DAYS,
      SETTING_KEYS.INSPECTION_REMINDERS_DAYS,
      SETTING_KEYS.INSPECTION_REMINDERS_OPEN,
      SETTING_KEYS.INSPECTION_REMINDERS_CLOSE,
      SETTING_KEYS.INSPECTION_REMINDERS_TECHNICIANS,
      SETTING_KEYS.INSPECTION_REMINDERS_FALLBACK_PHONE,
    ]),
    getTechnicians(),
  ])
  const settings = result.success && result.data ? result.data : {}
  const technicians =
    techResult.success && techResult.data
      ? techResult.data.map((t) => ({ id: t.id, name: t.name }))
      : []
  return <InspectionRemindersSettings settings={settings} technicians={technicians} />
}
