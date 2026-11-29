import { spawn } from 'node:child_process'
import { CronJob } from 'cron'
import { withTenant } from '@/lib/tenant-db'
import { isDemoMode } from '@/lib/demo'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'demo-reset' })

/**
 * Auto-reset the demo org's data every 3 hours so visitors get a clean slate.
 * The seed script at prisma/seed_dummy_data.ts is idempotent and performs its
 * own cleanup + provisioning, so we just invoke it via tsx.
 *
 * Also: if the demo org is empty on boot (fresh container), seed immediately
 * so the demo is usable on first request.
 */

const DEMO_ORG_ID = 'cmmh0vczm0000oiyan37vuyqf'
const DEMO_PORTAL_SLUG = 'autohauz'
const SEED_SCRIPT = 'scripts/seed-demo.ts'

let seedInFlight = false

/**
 * Fail-closed database identity check: the reset must strictly abort
 * if the target is not the isolated demo tenant.
 */
async function verifyDemoTenantOrThrow(): Promise<void> {
  if (DEMO_ORG_ID !== 'cmmh0vczm0000oiyan37vuyqf') {
    throw new Error(
      'FAIL-CLOSED SAFETY ABORT: DEMO_ORG_ID constant does not match the dedicated demo tenant!'
    )
  }
  const org = await withTenant(DEMO_ORG_ID, (tx) =>
    tx.organization.findUnique({
      where: { id: DEMO_ORG_ID },
      select: { id: true, portalSlug: true, name: true },
    })
  )
  if (!org || org.id !== DEMO_ORG_ID || org.portalSlug !== DEMO_PORTAL_SLUG) {
    log.error('FAIL-CLOSED SAFETY ABORT: Target is NOT the isolated demo tenant!', { org })
    throw new Error('FAIL-CLOSED SAFETY ABORT: Target is NOT the isolated demo tenant!')
  }
}

async function runSeed(): Promise<void> {
  try {
    await verifyDemoTenantOrThrow()
  } catch (err) {
    log.error('Demo tenant verification failed before seed execution', { err })
    return
  }

  return new Promise((resolve) => {
    if (seedInFlight) {
      log.warn('Seed already running, skipping this tick')
      resolve()
      return
    }
    seedInFlight = true
    const startedAt = Date.now()
    log.info('Starting seed', { script: SEED_SCRIPT })

    const child = spawn('npx', ['tsx', SEED_SCRIPT], {
      cwd: process.cwd(),
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    child.stdout?.on('data', (buf: Buffer) => {
      const line = buf.toString().trimEnd()
      if (line) log.info(line)
    })
    child.stderr?.on('data', (buf: Buffer) => {
      const line = buf.toString().trimEnd()
      if (line) log.error(line)
    })

    child.on('close', (code) => {
      seedInFlight = false
      const ms = Date.now() - startedAt
      if (code === 0) {
        log.info('Seed completed', { durationMs: ms })
      } else {
        log.error('Seed exited non-zero', { exitCode: code, durationMs: ms })
      }
      resolve()
    })
    child.on('error', (err) => {
      seedInFlight = false
      log.error('Could not spawn seed process', { err })
      resolve()
    })
  })
}

async function seedIfEmpty() {
  try {
    // Not a sweep despite living beside them: this job names one organisation,
    // so it can simply declare it. It was on the module client only because
    // every other file in this directory was.
    const count = await withTenant(DEMO_ORG_ID, (tx) =>
      tx.customer.count({ where: { organizationId: DEMO_ORG_ID } })
    )
    if (count === 0) {
      log.info('Demo org empty on boot, seeding now')
      await runSeed()
    } else {
      log.info('Demo org already populated, skipping boot seed', { customers: count })
    }
  } catch (err) {
    log.error('Boot-seed check failed', { err })
  }
}

/** One tick of the job, callable by the timer below or over HTTP (see cron/jobs.ts). */
export async function runDemoReset(): Promise<void> {
  await withJobLease(
    'demo-reset',
    async () => {
      try {
        await runSeed()
      } catch (err) {
        log.error('Scheduled reset failed', { err })
      }
    },
    1800000
  )
}

/**
 * Schedules the 3-hourly demo reset. No-ops unless DEMO_MODE=true.
 * Call once from instrumentation.ts at server startup.
 */
export function startDemoResetCron() {
  if (!isDemoMode) return

  // Fire-and-forget boot seed — don't block instrumentation.register().
  void seedIfEmpty()

  const job = new CronJob('0 */3 * * *', runDemoReset)
  job.start()
  log.info('Demo reset scheduled', { schedule: '0 */3 * * *' })
}
