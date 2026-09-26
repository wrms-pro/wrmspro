import 'server-only'

import { notify } from '@/lib/notify'
import { serviceRecordHref } from '@/lib/service-record'
import { withTenant } from '@/lib/tenant-db'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'

/**
 * In-app alerts for what happens to a job: its technician changes, it is
 * completed, it is parked waiting for parts, or it resumes.
 *
 * Each kind is switched on separately under Settings -> Alerts and is off until
 * a workshop turns it on, so an existing workshop's notification bell does not
 * change the day this ships. Delivery is the existing `notify()` -- the same
 * bell, list and live push as every other notification.
 */

export type JobActivity = 'technicianChanged' | 'completed' | 'parked' | 'resumed'

export const JOB_ACTIVITY_SETTING: Record<JobActivity, string> = {
  technicianChanged: SETTING_KEYS.ALERTS_JOB_TECHNICIAN_CHANGED,
  completed: SETTING_KEYS.ALERTS_JOB_COMPLETED,
  parked: SETTING_KEYS.ALERTS_JOB_PARKED,
  resumed: SETTING_KEYS.ALERTS_JOB_RESUMED,
}

/** Which alert, if any, a status change is. Statuses per lib/work-order-status. */
export function statusActivity(from: string | null | undefined, to: string): JobActivity | null {
  if (from === to) return null
  if (to === 'completed') return 'completed'
  if (to === 'waiting-parts') return 'parked'
  if (from === 'waiting-parts' && to === 'in-progress') return 'resumed'
  return null
}

type Job = {
  id: string
  title: string | null
  invoiceNumber?: string | null
  vehicleId?: string | null
}

const TITLES: Record<JobActivity, string> = {
  technicianChanged: 'Technician changed',
  completed: 'Job completed',
  parked: 'Job parked',
  resumed: 'Job resumed',
}

/**
 * Send one job-activity alert if the workshop has that kind switched on.
 * Never throws: an alert that cannot be sent must not fail the change it
 * describes (notify() already swallows its own delivery failures).
 */
export async function alertJobActivity(
  organizationId: string,
  activity: JobActivity,
  job: Job,
  detail?: string
): Promise<void> {
  try {
    const setting = await withTenant(organizationId, (tx) =>
      tx.appSetting.findFirst({
        where: { organizationId, key: JOB_ACTIVITY_SETTING[activity] },
        select: { value: true },
      })
    )
    if (setting?.value !== 'true') return

    const name = job.invoiceNumber || job.title || 'A job'
    const message = {
      technicianChanged: `${name} is now with ${detail || 'no technician'}.`,
      completed: `${name} was marked completed.`,
      parked: `${name} is waiting for parts.`,
      resumed: `${name} is back in progress.`,
    }[activity]

    await notify({
      organizationId,
      type: `job_${activity}`,
      title: TITLES[activity],
      message,
      entityType: 'ServiceRecord',
      entityId: job.id,
      entityUrl: serviceRecordHref({ id: job.id, vehicleId: job.vehicleId }),
    })
  } catch {
    // See above: the change stands whether or not the alert went out.
  }
}
