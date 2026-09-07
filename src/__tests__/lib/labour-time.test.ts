/**
 * Labour was only ever a billing quantity: ServiceLabor.hours is typed in by
 * hand, so the system recorded what was charged and never what was spent.
 * Nothing could answer how long a job actually took, or how much of that was
 * waiting rather than working.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AppError } from '@/lib/errors'
import {
  assertClosable,
  billableMinutesOf,
  findOverlaps,
  isEndReason,
  summariseLabour,
  TIME_ENTRY_END_REASONS,
  type TimeEntryLike,
  workedMinutes,
} from '@/lib/labour-time'

const NOW = new Date('2026-08-28T15:00:00Z')
const at = (hhmm: string) => new Date(`2026-08-28T${hhmm}:00Z`)

function entry(overrides: Partial<TimeEntryLike> = {}): TimeEntryLike {
  return {
    startedAt: at('09:00'),
    endedAt: at('11:00'),
    billableMinutes: null,
    ...overrides,
  }
}

describe('workedMinutes', () => {
  it('measures a closed entry', () => {
    expect(workedMinutes(entry(), NOW)).toBe(120)
  })

  it('measures a running entry against now, so a live clock reads correctly', () => {
    expect(workedMinutes(entry({ startedAt: at('14:00'), endedAt: null }), NOW)).toBe(60)
  })

  it('never returns a negative duration', () => {
    // Clock skew between a tablet and the server should not produce -5 minutes.
    expect(workedMinutes(entry({ startedAt: at('11:00'), endedAt: at('09:00') }), NOW)).toBe(0)
  })

  it('rounds to whole minutes', () => {
    const started = new Date('2026-08-28T09:00:00Z')
    const ended = new Date('2026-08-28T09:00:40Z')
    expect(workedMinutes({ startedAt: started, endedAt: ended, billableMinutes: null }, NOW)).toBe(
      1
    )
  })
})

describe('billableMinutesOf', () => {
  it('bills the measured time by default', () => {
    expect(billableMinutesOf(entry(), NOW)).toBe(120)
  })

  it('honours an explicit override for goodwill or warranty work', () => {
    expect(billableMinutesOf(entry({ billableMinutes: 30 }), NOW)).toBe(30)
  })

  it('honours an override of zero, which is the goodwill case', () => {
    // Must not be confused with "not set". A written-off job bills nothing.
    expect(billableMinutesOf(entry({ billableMinutes: 0 }), NOW)).toBe(0)
  })

  it('bills nothing for a clock still running', () => {
    // Letting a running clock inflate an invoice is how a job gets billed for
    // a weekend nobody worked.
    expect(billableMinutesOf(entry({ endedAt: null }), NOW)).toBe(0)
  })

  it('still honours an override on a running entry', () => {
    expect(billableMinutesOf(entry({ endedAt: null, billableMinutes: 45 }), NOW)).toBe(45)
  })

  it('never bills a negative amount', () => {
    expect(billableMinutesOf(entry({ billableMinutes: -30 }), NOW)).toBe(0)
  })
})

describe('summariseLabour', () => {
  it('is all zeroes for a job nobody has touched', () => {
    expect(summariseLabour([], NOW)).toMatchObject({
      workedMinutes: 0,
      billableMinutes: 0,
      isRunning: false,
      entryCount: 0,
    })
  })

  it('adds up a day of start, pause, resume', () => {
    const summary = summariseLabour(
      [
        entry({ startedAt: at('09:00'), endedAt: at('12:00'), endReason: 'break' }),
        entry({ startedAt: at('13:00'), endedAt: at('16:00'), endReason: 'completed' }),
      ],
      NOW
    )
    expect(summary.workedMinutes).toBe(360)
    expect(summary.billableMinutes).toBe(360)
    expect(summary.entryCount).toBe(2)
    expect(summary.isRunning).toBe(false)
  })

  it('reports a running clock without billing it', () => {
    const summary = summariseLabour(
      [
        entry({ startedAt: at('09:00'), endedAt: at('11:00') }),
        entry({ startedAt: at('14:00'), endedAt: null }),
      ],
      NOW
    )
    expect(summary.isRunning).toBe(true)
    expect(summary.workedMinutes).toBe(180)
    expect(summary.billableMinutes).toBe(120)
  })

  it('separates time lost to the customer or a supplier', () => {
    // Answers "why did this job take three days" without changing what was
    // spent -- the technician really was working during that entry; the block
    // is what stopped them.
    const summary = summariseLabour(
      [
        entry({ startedAt: at('09:00'), endedAt: at('10:00'), endReason: 'waiting-parts' }),
        entry({ startedAt: at('10:00'), endedAt: at('11:00'), endReason: 'waiting-approval' }),
        entry({ startedAt: at('11:00'), endedAt: at('12:00'), endReason: 'break' }),
      ],
      NOW
    )
    expect(summary.blockedMinutes).toBe(120)
    expect(summary.workedMinutes).toBe(180)
  })

  it('converts to decimal hours once, so the invoice and the report agree', () => {
    const summary = summariseLabour([entry({ startedAt: at('09:00'), endedAt: at('10:20') })], NOW)
    expect(summary.billableMinutes).toBe(80)
    expect(summary.billableHours).toBe(1.33)
  })

  it('respects per-entry billing overrides in the total', () => {
    const summary = summariseLabour(
      [
        entry({ startedAt: at('09:00'), endedAt: at('12:00') }),
        entry({ startedAt: at('13:00'), endedAt: at('16:00'), billableMinutes: 60 }),
      ],
      NOW
    )
    expect(summary.workedMinutes).toBe(360)
    expect(summary.billableMinutes).toBe(240)
  })
})

describe('findOverlaps', () => {
  it('finds none in an ordinary pause-and-resume day', () => {
    expect(
      findOverlaps(
        [
          entry({ startedAt: at('09:00'), endedAt: at('12:00') }),
          entry({ startedAt: at('13:00'), endedAt: at('16:00') }),
        ],
        NOW
      )
    ).toEqual([])
  })

  it('does not treat touching entries as overlapping', () => {
    // One ending exactly as the next begins is the normal shape of
    // pause-then-resume, not a double-count.
    expect(
      findOverlaps(
        [
          entry({ startedAt: at('09:00'), endedAt: at('12:00') }),
          entry({ startedAt: at('12:00'), endedAt: at('14:00') }),
        ],
        NOW
      )
    ).toEqual([])
  })

  it('catches a backdated correction that double-counts an hour', () => {
    // The database refuses two OPEN entries for one technician; this is the
    // rest -- closed entries that overlap, which arrive through corrections
    // and imports and would let a day total more hours than it contains.
    expect(
      findOverlaps(
        [
          entry({ startedAt: at('09:00'), endedAt: at('12:00') }),
          entry({ startedAt: at('11:00'), endedAt: at('13:00') }),
        ],
        NOW
      )
    ).toEqual([[0, 1]])
  })

  it('reports indices into the original array, not the sorted one', () => {
    // Passed in out of order: the caller has to be able to find the rows.
    const overlaps = findOverlaps(
      [
        entry({ startedAt: at('11:00'), endedAt: at('13:00') }),
        entry({ startedAt: at('09:00'), endedAt: at('12:00') }),
      ],
      NOW
    )
    expect(overlaps).toEqual([[0, 1]])
  })

  it('catches a running entry overlapping a closed one', () => {
    expect(
      findOverlaps(
        [
          entry({ startedAt: at('14:00'), endedAt: null }),
          entry({ startedAt: at('14:30'), endedAt: at('14:45') }),
        ],
        NOW
      )
    ).toEqual([[0, 1]])
  })

  it('finds every colliding pair, not just the first', () => {
    const overlaps = findOverlaps(
      [
        entry({ startedAt: at('09:00'), endedAt: at('15:00') }),
        entry({ startedAt: at('10:00'), endedAt: at('11:00') }),
        entry({ startedAt: at('12:00'), endedAt: at('13:00') }),
      ],
      NOW
    )
    expect(overlaps).toHaveLength(2)
  })
})

describe('assertClosable', () => {
  it('accepts a normal stop', () => {
    expect(() => assertClosable(entry({ endedAt: null }), at('12:00'), 'break')).not.toThrow()
  })

  it('rejects stopping an entry twice as a conflict', () => {
    // The technician tapped twice, or stopped it on another device. The
    // request was well-formed; the state had moved on.
    try {
      assertClosable(entry(), at('12:00'), 'break')
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect((error as AppError).code).toBe('CONFLICT')
    }
  })

  it('rejects an unknown reason', () => {
    try {
      assertClosable(entry({ endedAt: null }), at('12:00'), 'went-home')
      throw new Error('should have thrown')
    } catch (error) {
      expect((error as AppError).code).toBe('VALIDATION_ERROR')
    }
  })

  it('rejects an end before the start', () => {
    try {
      assertClosable(entry({ startedAt: at('12:00'), endedAt: null }), at('09:00'), 'break')
      throw new Error('should have thrown')
    } catch (error) {
      expect((error as AppError).code).toBe('VALIDATION_ERROR')
    }
  })

  it('accepts every declared reason', () => {
    for (const reason of TIME_ENTRY_END_REASONS) {
      expect(() => assertClosable(entry({ endedAt: null }), at('12:00'), reason)).not.toThrow()
      expect(isEndReason(reason)).toBe(true)
    }
  })
})

describe('the database enforces one running clock per technician', () => {
  // The partial unique index is the only thing that holds under concurrency:
  // two tablets, or one double-tapped button, must not open two entries for
  // the same person. Prisma's schema language cannot express `WHERE`, so it
  // lives in raw SQL and is invisible to `prisma migrate diff` -- which is
  // exactly why it needs a test watching it.
  const migration = readFileSync(
    'prisma/migrations/20260828120000_time_entries/migration.sql',
    'utf-8'
  )

  it('creates the partial unique index', () => {
    expect(migration).toMatch(/CREATE UNIQUE INDEX[\s\S]*?time_entries_one_open_per_technician/)
    expect(migration).toMatch(/WHERE\s+"endedAt"\s+IS\s+NULL/)
  })

  it('keeps the check constraints that stop impossible rows', () => {
    expect(migration).toContain('time_entries_ends_after_start')
    expect(migration).toContain('time_entries_billable_non_negative')
  })
})
