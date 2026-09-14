import { NextResponse } from 'next/server'
import { secretsMatch } from '@/lib/constant-time'
import { CRON_JOBS, isCronJobName } from '@/lib/cron/jobs'
import { requestLogger } from '@/lib/request-context'

/**
 * Runs one scheduled job, for an external scheduler.
 *
 *   POST /api/v1/cron/<job>
 *   Authorization: Bearer <CRON_SECRET>
 *
 * `<job>` is a key of CRON_JOBS. The job takes its own lease, so a call that
 * lands while the same job is already running elsewhere returns promptly
 * without running it twice. The response says which it was.
 *
 * Long-running: the route waits for the job to finish so the scheduler sees
 * a failure as a failure. Give the schedule's target a timeout that covers
 * the slowest job (report schedules render PDFs), and keep the Lambda's
 * timeout above it.
 */
export const maxDuration = 300

export async function POST(request: Request, { params }: { params: Promise<{ job: string }> }) {
  const secret = process.env.CRON_SECRET
  const authorization = request.headers.get('authorization')
  if (!secret || !secretsMatch(`Bearer ${secret}`, authorization)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { job } = await params
  if (!isCronJobName(job)) {
    return NextResponse.json({ error: 'Unknown job' }, { status: 404 })
  }

  const log = await requestLogger({ route: 'cron', job })
  const startedAt = Date.now()
  try {
    await CRON_JOBS[job].run()
    const durationMs = Date.now() - startedAt
    log.info('cron job ran', { durationMs })
    return NextResponse.json({ ok: true, job, durationMs })
  } catch (error) {
    log.error('cron job failed', { err: error, durationMs: Date.now() - startedAt })
    return NextResponse.json({ ok: false, job, error: 'Job failed' }, { status: 500 })
  }
}
