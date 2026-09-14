import { CronJob } from 'cron'
import { siteUrl } from '@/lib/external-links'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { forEachOrganization } from './for-each-organization'
import { sendOrgMail, getOrgFromAddress } from '@/lib/email'
import { notify } from '@/lib/notify'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'check-licenses' })

const WRMS_PRO_COM_URL = siteUrl()
const EXPIRY_WARNING_DAYS = 14

export async function revalidateOrganizationLicense(organizationId: string, licenseKey: string) {
  let valid = false
  let plan = 'free'
  let expiresAt = ''

  // Only a 2xx answer is authoritative. Being unable to ask is not the same as
  // being told the licence is invalid, and the two used to take opposite
  // paths: a thrown network error left the stored state alone, while a 503
  // fell through to `valid = false` and wrote it. So an outage at the licence
  // server -- or a deploy, or a ten-second timeout on a slow link -- revoked
  // white-label branding for every tenant, and the next successful tick put it
  // back. Both now leave the stored state untouched.
  //
  // That cannot hand out an unearned licence, because `getFeatures` requires
  // `license.expiresAt` to be in the future as well as `license.valid` to be
  // true. An unreachable server means a licence lapses on its own schedule
  // rather than being cut off early. `license.checkedAt` stops advancing,
  // which is what the settings page shows, so the staleness is visible.
  let data: { valid?: unknown; plan?: string; expiresAt?: string }
  try {
    const response = await fetch(`${WRMS_PRO_COM_URL}/api/license/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: licenseKey, organizationId }),
      signal: AbortSignal.timeout(10000),
    })

    if (!response.ok) {
      log.warn('Licence server returned an error; keeping the stored licence state', {
        organizationId,
        status: response.status,
      })
      return
    }

    data = await response.json()
  } catch (error) {
    log.warn('Could not reach the licence server; keeping the stored licence state', {
      organizationId,
      error: error instanceof Error ? error.message : String(error),
    })
    return
  }

  valid = data.valid === true
  if (valid && data.plan) plan = data.plan
  if (data.expiresAt) expiresAt = data.expiresAt

  const now = new Date().toISOString()
  const orgMember = await db.organizationMember.findFirst({
    where: { organizationId },
    select: { userId: true },
  })

  if (!orgMember) return

  // One tenant transaction, sequential writes. A transaction client has no
  // $transaction to nest, and the four upserts differ only in key and value.
  //
  // Deliberately after the fetch above rather than around it: that is a call to
  // wrms-pro.com with a ten-second timeout, and a Postgres connection held
  // across it is one nobody else can use for as long as they take to answer.
  await withTenant(organizationId, async (tx) => {
    const put = (key: string, value: string) =>
      tx.appSetting.upsert({
        where: { organizationId_key: { organizationId, key } },
        update: { value },
        create: { userId: orgMember.userId, organizationId, key, value },
      })

    await put('license.valid', String(valid))
    await put('license.checkedAt', now)
    await put('license.plan', plan)
    if (expiresAt) await put('license.expiresAt', expiresAt)
  })

  // Send expiry warning if within threshold
  if (valid && expiresAt) {
    const diff = new Date(expiresAt).getTime() - Date.now()
    const daysLeft = Math.ceil(diff / (1000 * 60 * 60 * 24))

    if (daysLeft <= EXPIRY_WARNING_DAYS && daysLeft > 0) {
      await sendExpiryWarning(organizationId, daysLeft)
    }
  }
}

export async function sendExpiryWarning(organizationId: string, daysLeft: number) {
  const today = new Date().toISOString().slice(0, 10)

  // organization_members carries no policy -- membership is what establishes
  // the current organisation -- so this one stays on the module client.
  const orgMember = await db.organizationMember.findFirst({
    where: { organizationId },
    select: { userId: true },
  })
  if (!orgMember) return

  // Reading "did we already warn today" and recording that we have belong in
  // one transaction. The job lease should stop two ticks overlapping, but a
  // check and a write either side of it is the shape that sends a customer the
  // same warning twice.
  const alreadyWarned = await withTenant(organizationId, async (tx) => {
    const lastWarning = await tx.appSetting.findUnique({
      where: { organizationId_key: { organizationId, key: 'license.lastExpiryWarning' } },
      select: { value: true },
    })
    if (lastWarning?.value === today) return true

    await tx.appSetting.upsert({
      where: { organizationId_key: { organizationId, key: 'license.lastExpiryWarning' } },
      update: { value: today },
      create: {
        userId: orgMember.userId,
        organizationId,
        key: 'license.lastExpiryWarning',
        value: today,
      },
    })
    return false
  })

  if (alreadyWarned) return

  // In-app notification
  await notify({
    type: 'license_expiring',
    title: `License expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
    message: 'Please renew your license to maintain full access to all features.',
    entityType: 'license',
    entityId: organizationId,
    entityUrl: '/settings/license',
    organizationId,
  })

  // Email notification to org owner
  try {
    const owner = await db.organizationMember.findFirst({
      where: { organizationId, role: 'owner' },
      include: { user: { select: { email: true } } },
    })
    if (!owner?.user.email) return

    const from = await getOrgFromAddress(organizationId)
    await sendOrgMail(organizationId, {
      from,
      to: owner.user.email,
      subject: `Your license expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
      html: `
        <div style="font-family: sans-serif; max-width: 600px;">
          <h2 style="color: #d97706;">License Expiration Notice</h2>
          <p>Your license will expire in <strong>${daysLeft} day${daysLeft === 1 ? '' : 's'}</strong>.</p>
          <p>Please renew your license to continue using all features without interruption.</p>
          <p>You can manage your license in <strong>Settings &gt; License</strong>.</p>
        </div>
      `,
    })
  } catch (error) {
    log.warn('License expiry email failed', { organizationId, err: error })
  }
}

/** One tick of the job, callable by the timer below or over HTTP (see cron/jobs.ts). */
export async function runCheckLicenses(): Promise<void> {
  await withJobLease('check-licenses', async () => {
    try {
      // The question this comment used to ask is now answered: list
      // organisations first and declare each in turn. See
      // `for-each-organization.ts` for why that was chosen over giving the
      // cron process a connection exempt from the policies.
      //
      // The revalidation itself calls wrms-pro.com, so it stays outside the
      // transaction that reads the key -- one workshop's slow licence server
      // must not hold a Postgres connection, and `check:network-in-tx`
      // refuses it besides.
      await forEachOrganization('check-licenses', async (organizationId) => {
        const setting = await withTenant(organizationId, (tx) =>
          tx.appSetting.findFirst({
            where: { organizationId, key: 'license.key' },
            select: { value: true },
          })
        )
        if (!setting) return

        // Kept inside the loop as well as in the iterator: a failure here is
        // one workshop's licence server, and the iterator's own catch would
        // report it identically but this says which step failed.
        try {
          await revalidateOrganizationLicense(organizationId, setting.value)
        } catch (error) {
          log.error('License revalidation failed for organization', {
            organizationId,
            err: error,
          })
        }
      })
    } catch (error) {
      log.error('License revalidation sweep failed', { err: error })
    }
  })
}

/** Revalidates all license keys against wrms-pro.com daily at 00:00 UTC */
export function checkLicenses() {
  const job = new CronJob('0 0 * * *', runCheckLicenses)

  job.start()
}
