/**
 * updateServiceStatus(recordId, status: string) wrote whatever string it was
 * handed -- it did not even apply the Zod enum the create path uses. So any
 * value could become a status, and any status could jump to any other: a job
 * could go from pending straight to completed without ever being started, and
 * an invoice raised against it.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AppError } from '@/lib/errors'
import {
  allowedTransitions,
  assertTransition,
  canTransition,
  isActiveWork,
  isBlocked,
  isOpen,
  isTerminal,
  isWorkOrderStatus,
  WORK_ORDER_STATUSES,
  type WorkOrderStatus,
} from '@/lib/work-order-status'

describe('the vocabulary', () => {
  it('keeps the original four spellings, so existing rows and filters still match', () => {
    // Changing any of these would silently orphan saved filters, SMS template
    // keys and every row already in the database.
    for (const legacy of ['pending', 'in-progress', 'waiting-parts', 'completed']) {
      expect(WORK_ORDER_STATUSES).toContain(legacy)
    }
  })

  it('adds the three states the old vocabulary could not express', () => {
    // The old set could say "the job stopped" but not why, so a job blocked on
    // a customer looked identical to one being actively worked.
    for (const added of ['paused', 'waiting-approval', 'cancelled']) {
      expect(WORK_ORDER_STATUSES).toContain(added)
    }
  })

  it('recognises only its own statuses', () => {
    expect(isWorkOrderStatus('in-progress')).toBe(true)
    for (const junk of ['', 'INPROGRESS', 'done', null, undefined, 42, {}]) {
      expect(isWorkOrderStatus(junk)).toBe(false)
    }
  })
})

describe('transitions', () => {
  it('will not complete a job that was never started', () => {
    // The case that motivated this: pending -> completed skipped the work and
    // could still raise an invoice.
    expect(canTransition('pending', 'completed')).toBe(false)
  })

  it('will not pause or block a job nobody has picked up', () => {
    expect(canTransition('pending', 'paused')).toBe(false)
    expect(canTransition('pending', 'waiting-parts')).toBe(false)
    expect(canTransition('pending', 'waiting-approval')).toBe(false)
  })

  it('lets a pending job start or be cancelled', () => {
    expect(canTransition('pending', 'in-progress')).toBe(true)
    expect(canTransition('pending', 'cancelled')).toBe(true)
  })

  it('lets work in progress stop for any of the real reasons', () => {
    for (const to of ['paused', 'waiting-parts', 'waiting-approval', 'completed', 'cancelled']) {
      expect(canTransition('in-progress', to)).toBe(true)
    }
  })

  it('lets a stopped job resume', () => {
    for (const from of ['paused', 'waiting-parts', 'waiting-approval']) {
      expect(canTransition(from, 'in-progress')).toBe(true)
    }
  })

  it('lets any started job be completed, without resuming first', () => {
    // Parts arrive and get fitted; the technician marks it done. Requiring a
    // detour through in-progress would be friction with no safety gain -- the
    // work demonstrably started, which is the thing worth protecting.
    for (const from of ['in-progress', 'paused', 'waiting-parts', 'waiting-approval']) {
      expect(canTransition(from, 'completed')).toBe(true)
    }
  })

  it('refuses to complete a job that was never started or was cancelled', () => {
    expect(canTransition('pending', 'completed')).toBe(false)
    expect(canTransition('cancelled', 'completed')).toBe(false)
  })

  it('lets one blocked reason become another without resuming first', () => {
    // Parts arrive, and now the customer has to approve the extra cost.
    expect(canTransition('waiting-parts', 'waiting-approval')).toBe(true)
    expect(canTransition('waiting-approval', 'waiting-parts')).toBe(true)
  })

  it('allows reopening a completed job, to the queue or straight back to work', () => {
    // The car comes back; the fault was not fixed. Forbidding this produces
    // duplicate work orders and loses the history. The work-orders UI reopens
    // to pending; picking it straight back up is equally real.
    expect(canTransition('completed', 'pending')).toBe(true)
    expect(canTransition('completed', 'in-progress')).toBe(true)
  })

  it('does not let a completed job slide sideways into a blocked state', () => {
    for (const to of ['paused', 'waiting-parts', 'waiting-approval', 'cancelled']) {
      expect(canTransition('completed', to)).toBe(false)
    }
  })

  it('allows a cancelled job to be reinstated, but only to pending', () => {
    expect(canTransition('cancelled', 'pending')).toBe(true)
    expect(canTransition('cancelled', 'in-progress')).toBe(false)
    expect(canTransition('cancelled', 'completed')).toBe(false)
  })

  it('treats a repeat of the current status as a no-op, not an error', () => {
    // Status buttons get double-clicked.
    for (const status of WORK_ORDER_STATUSES) {
      expect(canTransition(status, status)).toBe(true)
    }
  })

  it('never accepts a target outside the vocabulary', () => {
    for (const junk of ['done', '', null, undefined, 7]) {
      expect(canTransition('in-progress', junk)).toBe(false)
    }
  })

  describe('records with a status this vocabulary does not know', () => {
    // Rows predate it, imports invent their own, and the column default is
    // still "completed". Stranding such a record permanently is a worse
    // failure than allowing someone to correct it.
    it('lets an unrecognised status be corrected to a valid one', () => {
      expect(canTransition('legacy-imported', 'in-progress')).toBe(true)
      expect(canTransition(null, 'pending')).toBe(true)
    })

    it('still refuses to move it to nonsense', () => {
      expect(canTransition('legacy-imported', 'also-nonsense')).toBe(false)
    })
  })
})

describe('allowedTransitions', () => {
  it('gives the UI exactly the buttons it may show', () => {
    expect([...allowedTransitions('pending')]).toEqual(['in-progress', 'cancelled'])
  })

  it('offers everything for a record whose status is unrecognised', () => {
    expect(allowedTransitions('legacy')).toEqual(WORK_ORDER_STATUSES)
  })

  it('agrees with canTransition for every pair', () => {
    // The two must not drift: the UI would offer a button the server rejects.
    for (const from of WORK_ORDER_STATUSES) {
      for (const to of WORK_ORDER_STATUSES) {
        if (from === to) continue
        expect(allowedTransitions(from).includes(to)).toBe(canTransition(from, to))
      }
    }
  })
})

describe('assertTransition', () => {
  it('passes a legal move', () => {
    expect(() => assertTransition('pending', 'in-progress')).not.toThrow()
  })

  it('rejects an illegal move as a conflict, not a validation error', () => {
    // The input was well-formed; the record simply was not in a state where it
    // applies -- usually because someone else moved it first.
    try {
      assertTransition('pending', 'completed')
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect((error as AppError).code).toBe('CONFLICT')
    }
  })

  it('rejects an unknown target as a validation error', () => {
    try {
      assertTransition('pending', 'teleported')
      throw new Error('should have thrown')
    } catch (error) {
      expect((error as AppError).code).toBe('VALIDATION_ERROR')
    }
  })

  it('says what it refused, in terms the user can act on', () => {
    expect(() => assertTransition('pending', 'completed')).toThrow(
      /"pending" cannot move to "completed"/
    )
  })
})

describe('classification', () => {
  it('runs the clock only while someone is actually working', () => {
    // Labour accrues on in-progress alone. A job blocked on a customer over a
    // weekend must not bill for the weekend.
    expect(isActiveWork('in-progress')).toBe(true)
    for (const idle of ['pending', 'paused', 'waiting-parts', 'waiting-approval', 'completed']) {
      expect(isActiveWork(idle)).toBe(false)
    }
  })

  it('separates "blocked on someone else" from merely stopped', () => {
    expect(isBlocked('waiting-parts')).toBe(true)
    expect(isBlocked('waiting-approval')).toBe(true)
    // Paused is the workshop's own choice, and reports differently.
    expect(isBlocked('paused')).toBe(false)
  })

  it('treats cancelled as finished, not as open', () => {
    expect(isTerminal('cancelled')).toBe(true)
    expect(isTerminal('completed')).toBe(true)
    expect(isOpen('cancelled')).toBe(false)
  })

  it('counts every non-terminal status as still on the workshop plate', () => {
    for (const open of ['pending', 'in-progress', 'paused', 'waiting-parts', 'waiting-approval']) {
      expect(isOpen(open)).toBe(true)
    }
  })

  it('covers every status in the vocabulary', () => {
    // Guards against a status added later that no classifier accounts for.
    for (const status of WORK_ORDER_STATUSES as readonly WorkOrderStatus[]) {
      const classified = isActiveWork(status) || isBlocked(status) || isTerminal(status)
      const pendingOrPaused = status === 'pending' || status === 'paused'
      expect(classified || pendingOrPaused).toBe(true)
    }
  })
})

describe('the work-orders UI cannot offer a move the server refuses', () => {
  // The UI keeps its own statusTransitions map, with i18n action keys. If it
  // drifts past what the server allows, the button is there, the user presses
  // it, and the action fails -- which reads as a bug in the feature rather
  // than as two lists disagreeing. Read statically so the check costs nothing.
  const source = readFileSync('src/app/(authenticated)/work-orders/work-orders-client.tsx', 'utf-8')
  const block = source.slice(source.indexOf('const statusTransitions'))
  const map = block.slice(0, block.indexOf('\n}'))

  it('finds the map at all', () => {
    // Without this the rest passes vacuously if the map is ever renamed.
    expect(map).toContain('target:')
  })

  it('offers only transitions the state machine allows', () => {
    // Each entry is `from: [ { actionKey, target }, ... ]`.
    const entries = [...map.matchAll(/^\s*['"]?([a-z-]+)['"]?:\s*\[([\s\S]*?)\],/gm)]
    expect(entries.length).toBeGreaterThan(2)

    for (const [, from, body] of entries) {
      for (const [, target] of body.matchAll(/target:\s*['"]([a-z-]+)['"]/g)) {
        expect(
          canTransition(from, target),
          `the UI offers ${from} -> ${target}, which the server rejects`
        ).toBe(true)
      }
    }
  })
})
