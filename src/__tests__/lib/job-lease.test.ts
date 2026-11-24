/**
 * One instance at a time, per scheduled job.
 *
 * Twelve cron jobs run inside the Next.js process. At two instances each one
 * fires twice -- two low-stock emails to the same workshop, two SMS to the same
 * customer, two recurring invoices for the same period. That is risk R3 in the
 * Phase 0 audit and it is what stops this running behind more than one
 * container.
 *
 * The behaviour that matters most is the unhappy path: what happens when the
 * lease cannot be taken, when the job throws, and when the lease table itself
 * is unreachable. Getting the happy path right is easy.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({
  db: { $queryRaw: vi.fn(), $executeRaw: vi.fn() },
}))

import { db } from '@/lib/db'
import { INSTANCE_ID, withJobLease } from '@/lib/cron/job-lease'

const acquired = () => vi.mocked(db.$queryRaw).mockResolvedValue([{ holder: INSTANCE_ID }] as never)
const heldElsewhere = () => vi.mocked(db.$queryRaw).mockResolvedValue([] as never)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
})

describe('withJobLease', () => {
  it('runs the job when it takes the lease', async () => {
    acquired()
    const work = vi.fn().mockResolvedValue(undefined)

    expect(await withJobLease('nightly', work)).toBe('ran')
    expect(work).toHaveBeenCalledOnce()
  })

  it('does not run the job when another instance holds it', async () => {
    // The normal path on every instance but one. Not an error.
    heldElsewhere()
    const work = vi.fn()

    expect(await withJobLease('nightly', work)).toBe('held-elsewhere')
    expect(work).not.toHaveBeenCalled()
  })

  it('releases the lease afterwards', async () => {
    acquired()
    await withJobLease('nightly', async () => {
      // a job that does nothing, so only the lease handling is observed
    })
    expect(db.$executeRaw).toHaveBeenCalledOnce()
  })

  it('releases the lease even when the job throws', async () => {
    // Otherwise one failure blocks the job for the rest of its TTL.
    acquired()
    const result = await withJobLease('nightly', async () => {
      throw new Error('the job blew up')
    })

    expect(result).toBe('failed')
    expect(db.$executeRaw, 'a failed job kept its lease').toHaveBeenCalledOnce()
  })

  it('does not rethrow a job failure', async () => {
    // The tick has nowhere to put it; the jobs already log their own errors.
    acquired()
    await expect(
      withJobLease('nightly', async () => {
        throw new Error('boom')
      })
    ).resolves.toBe('failed')
  })

  it('does not release a lease it never took', async () => {
    heldElsewhere()
    await withJobLease('nightly', async () => {
      // a job that does nothing, so only the lease handling is observed
    })
    expect(db.$executeRaw, 'released another instance’s lease').not.toHaveBeenCalled()
  })

  describe('when the lease table is unreachable', () => {
    it('skips the job rather than running it', async () => {
      // Failing closed. The alternative is every instance running the job
      // whenever the database hiccups, which is the exact duplication this
      // exists to prevent.
      vi.mocked(db.$queryRaw).mockRejectedValue(new Error('connection refused'))
      const work = vi.fn()

      await withJobLease('nightly', work)

      expect(work).not.toHaveBeenCalled()
    })

    it('does not call it held elsewhere', async () => {
      // This assertion used to read `.toBe('held-elsewhere')`, under a heading
      // that says the table is unreachable -- the test documented the
      // conflation it was pinning. Seen for real while running the app with no
      // database: a single instance logged "Lease held elsewhere" on every
      // tick, which sends whoever reads it looking for a second instance that
      // does not exist.
      vi.mocked(db.$queryRaw).mockRejectedValue(new Error('connection refused'))

      expect(await withJobLease('nightly', vi.fn())).toBe('failed')
    })
  })

  it('survives a failed release', async () => {
    // The lease expires on its own; releasing only shortens the wait.
    acquired()
    vi.mocked(db.$executeRaw).mockRejectedValue(new Error('gone'))

    await expect(
      withJobLease('nightly', async () => {
        // a job that does nothing, so only the lease handling is observed
      })
    ).resolves.toBe('ran')
  })

  it('identifies this process with a value it did not have before restart', () => {
    // A restarted instance must not recognise its own pre-crash lease as one it
    // still holds, or a crash loop would renew a lease it is not acting on.
    expect(INSTANCE_ID).toMatch(/^[0-9a-f-]{36}$/)
  })
})
