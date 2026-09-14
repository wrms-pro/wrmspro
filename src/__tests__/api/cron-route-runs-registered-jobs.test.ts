/**
 * /api/v1/cron/[job] is how an external scheduler runs the jobs that used to
 * run only on in-process timers. It must refuse anyone without CRON_SECRET,
 * refuse names that are not jobs, and run exactly the job it was asked for.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { run } = vi.hoisted(() => ({ run: vi.fn() }))
vi.mock('@/lib/cron/jobs', () => ({
  CRON_JOBS: { 'scheduled-messages': { schedule: '* * * * *', run } },
  isCronJobName: (name: string) => name === 'scheduled-messages',
}))
vi.mock('@/lib/request-context', () => ({
  requestLogger: async () => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn() }),
}))

import { POST } from '@/app/api/v1/cron/[job]/route'

function call(job: string, authorization?: string) {
  const request = new Request(`http://x/api/v1/cron/${job}`, {
    method: 'POST',
    headers: authorization ? { authorization } : {},
  })
  return POST(request, { params: Promise.resolve({ job }) })
}

beforeEach(() => {
  vi.resetAllMocks()
  process.env.CRON_SECRET = 'top-secret'
})

describe('the cron route', () => {
  it('refuses a caller without the secret', async () => {
    const res = await call('scheduled-messages')
    expect(res.status).toBe(401)
    expect(run).not.toHaveBeenCalled()
  })

  it('refuses the wrong secret', async () => {
    const res = await call('scheduled-messages', 'Bearer nope')
    expect(res.status).toBe(401)
    expect(run).not.toHaveBeenCalled()
  })

  it('refuses to run at all when no secret is configured', async () => {
    delete process.env.CRON_SECRET
    const res = await call('scheduled-messages', 'Bearer ')
    expect(res.status).toBe(401)
  })

  it('does not know jobs that are not registered', async () => {
    const res = await call('drop-everything', 'Bearer top-secret')
    expect(res.status).toBe(404)
    expect(run).not.toHaveBeenCalled()
  })

  it('runs the job it was asked for and reports the duration', async () => {
    run.mockResolvedValue(undefined)
    const res = await call('scheduled-messages', 'Bearer top-secret')
    expect(res.status).toBe(200)
    expect(run).toHaveBeenCalledTimes(1)
    const body = await res.json()
    expect(body).toMatchObject({ ok: true, job: 'scheduled-messages' })
    expect(typeof body.durationMs).toBe('number')
  })

  it('reports a job that threw as a failure, so the scheduler retries', async () => {
    run.mockRejectedValue(new Error('boom'))
    const res = await call('scheduled-messages', 'Bearer top-secret')
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ ok: false, job: 'scheduled-messages' })
  })
})
