/**
 * The Timesheets actions: who may do what, inside which workshop, and what a
 * correction leaves behind.
 *
 * The properties worth holding:
 *
 *  - Timesheets → View reads; Timesheets → Edit adds, corrects, stops and
 *    deletes. Neither implies the other's power over jobs: editing timesheets
 *    does not let you clock on (a work-order change), and editing jobs does
 *    not let you read everyone's hours.
 *  - every read and write names the caller's organisation, and a technician or
 *    job id from another workshop is refused before anything is written;
 *  - a manual entry is marked Manual, every correction says who made it, and
 *    each writes an audit event;
 *  - times are the workshop's, and a night shift typed as 22:00–02:00 ends on
 *    the next day.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
  logAuditAfterResponse: vi.fn(),
}))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    appSetting: { findMany: vi.fn() },
    technician: { findFirst: vi.fn(), findMany: vi.fn() },
    serviceRecord: { findFirst: vi.fn(), findMany: vi.fn() },
    timeEntry: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { logAuditAfterResponse } from '@/lib/audit'
import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import {
  correctTimeEntry,
  createTimeEntry,
  deleteTimeEntry,
  exportTimesheetCsv,
  getTimesheet,
  searchTimesheetJobs,
  stopTimeEntry,
} from '@/features/timesheets/Actions/timesheetActions'
import { clockIn } from '@/features/vehicles/Actions/timeEntryActions'

const ORG = 'org-a'
const TECH = { id: 'tech-1', name: 'Aroha Ngata', isActive: true }

function role(...permissions: Array<[string, string]>) {
  return {
    organizationId: ORG,
    role: 'member',
    roleId: 'role-1',
    customRole: {
      isAdmin: false,
      permissions: permissions.map(([action, subject]) => ({ action, subject })),
    },
  }
}

function asMember(membership: object) {
  vi.mocked(getCachedMembership).mockResolvedValue(membership as never)
}

/** Every `where` a mock was called with. */
function wheres(mock: { mock: { calls: unknown[][] } }) {
  return mock.mock.calls.map((call) => (call[0] as { where?: Record<string, unknown> })?.where)
}

/** Let withAuth's fire-and-forget audit run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function auditActions(): string[] {
  return vi
    .mocked(logAuditAfterResponse)
    .mock.calls.map((call) => (call[1] as { action: string }).action)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(getCachedSession).mockResolvedValue({
    user: { id: 'user-1', name: 'Mere Manager', email: 'mere@example.com' },
  } as never)
  asMember({ organizationId: ORG, role: 'owner', roleId: null, customRole: null })
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
  // The workshop is in Auckland.
  vi.mocked(db.appSetting.findMany).mockResolvedValue([
    { key: 'workshop.timezone', value: 'Pacific/Auckland' },
  ] as never)
  vi.mocked(db.technician.findFirst).mockResolvedValue(TECH as never)
  vi.mocked(db.technician.findMany).mockResolvedValue([TECH] as never)
  vi.mocked(db.serviceRecord.findFirst).mockResolvedValue({
    id: 'sr-1',
    vehicleId: 'veh-1',
  } as never)
  vi.mocked(db.timeEntry.findMany).mockResolvedValue([] as never)
  vi.mocked(db.timeEntry.findFirst).mockResolvedValue(null as never)
  vi.mocked(db.timeEntry.updateMany).mockResolvedValue({ count: 1 } as never)
  vi.mocked(db.timeEntry.deleteMany).mockResolvedValue({ count: 1 } as never)
})

describe('permissions', () => {
  it('lets Timesheets → View read, and not add, correct, stop or delete', async () => {
    asMember(role(['read', 'timesheets']))

    const view = await getTimesheet({})
    expect(view.success).toBe(true)
    expect(view.data?.canEdit).toBe(false)

    for (const attempt of [
      createTimeEntry({
        technicianId: 'tech-1',
        serviceRecordId: 'sr-1',
        date: '2026-09-21',
        startTime: '08:00',
        endTime: '10:00',
      }),
      correctTimeEntry({ id: 'te-1', date: '2026-09-21', startTime: '08:00', endTime: '10:00' }),
      stopTimeEntry({ id: 'te-1' }),
      deleteTimeEntry({ id: 'te-1' }),
      searchTimesheetJobs({ query: 'brake' }),
    ]) {
      const result = await attempt
      expect(result.success).toBe(false)
      expect(result.code).toBe('AUTHORIZATION_ERROR')
    }
    expect(db.timeEntry.create).not.toHaveBeenCalled()
    expect(db.timeEntry.update).not.toHaveBeenCalled()
    expect(db.timeEntry.updateMany).not.toHaveBeenCalled()
    expect(db.timeEntry.deleteMany).not.toHaveBeenCalled()
  })

  it('lets View export, since the file is the page’s own data', async () => {
    asMember(role(['read', 'timesheets']))
    const result = await exportTimesheetCsv({ preset: 'this-week' })
    expect(result.success).toBe(true)
  })

  it('does not let editing jobs read everyone’s hours', async () => {
    asMember(role(['update', 'services'], ['read', 'services']))
    const result = await getTimesheet({})
    expect(result.success).toBe(false)
    expect(result.code).toBe('AUTHORIZATION_ERROR')
  })

  it('does not let Timesheets → Edit clock on, which is a change to a job', async () => {
    asMember(role(['read', 'timesheets'], ['update', 'timesheets']))
    const result = await clockIn({ serviceRecordId: 'sr-1' })
    expect(result.success).toBe(false)
    expect(result.code).toBe('AUTHORIZATION_ERROR')
    expect(db.timeEntry.create).not.toHaveBeenCalled()
  })

  it('reports Edit to the page when the role has it', async () => {
    asMember(role(['read', 'timesheets'], ['update', 'timesheets']))
    const result = await getTimesheet({})
    expect(result.data?.canEdit).toBe(true)
  })
})

describe('tenant isolation', () => {
  it('scopes every read on the page to the caller’s workshop', async () => {
    await getTimesheet({ preset: 'last-month' })
    for (const where of [
      ...wheres(vi.mocked(db.timeEntry.findMany)),
      ...wheres(vi.mocked(db.technician.findMany)),
      ...wheres(vi.mocked(db.appSetting.findMany)),
    ]) {
      expect(where?.organizationId).toBe(ORG)
    }
    expect(vi.mocked(db.timeEntry.findMany)).toHaveBeenCalledTimes(2)
  })

  it('refuses a technician from another workshop in the filter', async () => {
    const result = await getTimesheet({ technicianId: 'someone-elses' })
    expect(result.success).toBe(false)
    expect(result.code).toBe('NOT_FOUND')
    expect(db.timeEntry.findMany).not.toHaveBeenCalled()
  })

  it('refuses a job from another workshop before writing anything', async () => {
    vi.mocked(db.serviceRecord.findFirst).mockResolvedValue(null as never)
    const result = await createTimeEntry({
      technicianId: 'tech-1',
      serviceRecordId: 'other-orgs-job',
      date: '2026-09-21',
      startTime: '08:00',
      endTime: '10:00',
    })
    expect(result.success).toBe(false)
    expect(result.code).toBe('NOT_FOUND')
    expect(wheres(vi.mocked(db.serviceRecord.findFirst))[0]).toMatchObject({ organizationId: ORG })
    expect(db.timeEntry.create).not.toHaveBeenCalled()
  })

  it('refuses a technician from another workshop before writing anything', async () => {
    vi.mocked(db.technician.findFirst).mockResolvedValue(null as never)
    const result = await createTimeEntry({
      technicianId: 'other-orgs-tech',
      serviceRecordId: 'sr-1',
      date: '2026-09-21',
      startTime: '08:00',
      endTime: '10:00',
    })
    expect(result.success).toBe(false)
    expect(wheres(vi.mocked(db.technician.findFirst))[0]).toMatchObject({ organizationId: ORG })
    expect(db.timeEntry.create).not.toHaveBeenCalled()
  })

  it('looks an entry up inside the workshop before correcting, stopping or deleting it', async () => {
    for (const attempt of [
      () =>
        correctTimeEntry({ id: 'te-x', date: '2026-09-21', startTime: '08:00', endTime: '09:00' }),
      () => stopTimeEntry({ id: 'te-x' }),
      () => deleteTimeEntry({ id: 'te-x' }),
    ]) {
      const result = await attempt()
      expect(result.code).toBe('NOT_FOUND')
    }
    for (const where of wheres(vi.mocked(db.timeEntry.findFirst))) {
      expect(where).toMatchObject({ id: 'te-x', organizationId: ORG })
    }
    expect(db.timeEntry.deleteMany).not.toHaveBeenCalled()
  })

  it('scopes job search to the workshop and bounds it', async () => {
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([] as never)
    await searchTimesheetJobs({ query: 'ABC' })
    const call = vi.mocked(db.serviceRecord.findMany).mock.calls[0][0] as {
      where: object
      take: number
    }
    expect(call.where).toMatchObject({ organizationId: ORG })
    expect(call.take).toBe(20)
  })
})

describe('createTimeEntry', () => {
  it('records a manual entry in workshop time, attributed to whoever added it', async () => {
    vi.mocked(db.timeEntry.create).mockImplementation((async (args: { data: object }) => ({
      id: 'te-new',
      ...args.data,
    })) as never)

    const result = await createTimeEntry({
      technicianId: 'tech-1',
      serviceRecordId: 'sr-1',
      date: '2026-09-21',
      startTime: '08:00',
      endTime: '10:30',
      note: 'Forgot to clock on',
    })

    expect(result.success).toBe(true)
    const data = vi.mocked(db.timeEntry.create).mock.calls[0][0].data as Record<string, unknown>
    expect(data).toMatchObject({
      organizationId: ORG,
      technicianId: 'tech-1',
      technicianName: TECH.name,
      serviceRecordId: 'sr-1',
      source: 'manual',
      adjustedById: 'user-1',
      adjustedByName: 'Mere Manager',
      note: 'Forgot to clock on',
    })
    // 08:00 NZST on 21 September is 20:00 UTC the day before.
    expect((data.startedAt as Date).toISOString()).toBe('2026-09-20T20:00:00.000Z')
    expect((data.endedAt as Date).toISOString()).toBe('2026-09-20T22:30:00.000Z')
    await flush()
    expect(auditActions()).toContain('timeEntry.create')
  })

  it('reads an end before the start as the next morning', async () => {
    vi.mocked(db.timeEntry.create).mockImplementation((async (args: { data: object }) => ({
      id: 'n',
      ...args.data,
    })) as never)
    await createTimeEntry({
      technicianId: 'tech-1',
      serviceRecordId: 'sr-1',
      date: '2026-09-21',
      startTime: '22:00',
      endTime: '02:00',
    })
    const data = vi.mocked(db.timeEntry.create).mock.calls[0][0].data as {
      startedAt: Date
      endedAt: Date
    }
    expect((data.endedAt.getTime() - data.startedAt.getTime()) / 60_000).toBe(240)
  })

  it('refuses an entry that overlaps another for the same technician', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue({
      startedAt: new Date('2026-09-20T21:00:00Z'),
      endedAt: new Date('2026-09-20T23:00:00Z'),
    } as never)
    const result = await createTimeEntry({
      technicianId: 'tech-1',
      serviceRecordId: 'sr-1',
      date: '2026-09-21',
      startTime: '08:00',
      endTime: '10:00',
    })
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/overlaps/)
    expect(wheres(vi.mocked(db.timeEntry.findFirst))[0]).toMatchObject({
      organizationId: ORG,
      technicianId: 'tech-1',
    })
    expect(db.timeEntry.create).not.toHaveBeenCalled()
  })

  it('refuses time that has not happened yet', async () => {
    const result = await createTimeEntry({
      technicianId: 'tech-1',
      serviceRecordId: 'sr-1',
      date: '2099-01-01',
      startTime: '08:00',
      endTime: '10:00',
    })
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/future/)
  })

  it('refuses a start and end that are the same', async () => {
    const result = await createTimeEntry({
      technicianId: 'tech-1',
      serviceRecordId: 'sr-1',
      date: '2026-09-21',
      startTime: '08:00',
      endTime: '08:00',
    })
    expect(result.success).toBe(false)
    expect(db.timeEntry.create).not.toHaveBeenCalled()
  })

  it('keeps recording finished time for a deactivated technician, but not a running clock', async () => {
    vi.mocked(db.technician.findFirst).mockResolvedValue({ ...TECH, isActive: false } as never)
    vi.mocked(db.timeEntry.create).mockResolvedValue({
      id: 'n',
      startedAt: new Date(),
      endedAt: new Date(),
      technicianName: TECH.name,
    } as never)

    const running = await createTimeEntry({
      technicianId: 'tech-1',
      serviceRecordId: 'sr-1',
      date: '2026-09-21',
      startTime: '08:00',
      endTime: '',
    })
    expect(running.success).toBe(false)
    expect(running.error).toMatch(/deactivated/)

    const finished = await createTimeEntry({
      technicianId: 'tech-1',
      serviceRecordId: 'sr-1',
      date: '2026-09-21',
      startTime: '08:00',
      endTime: '09:00',
    })
    expect(finished.success).toBe(true)
  })
})

describe('correctTimeEntry', () => {
  const STOPPED = {
    id: 'te-1',
    startedAt: new Date('2026-09-20T20:00:00Z'),
    endedAt: new Date('2026-09-20T22:00:00Z'),
    endReason: 'paused',
    note: 'original',
    technicianId: 'tech-1',
    technicianName: TECH.name,
    serviceRecord: { vehicleId: 'veh-1' },
  }

  it('changes the times, keeps the technician and job, and says who changed it', async () => {
    vi.mocked(db.timeEntry.findFirst)
      .mockResolvedValueOnce(STOPPED as never) // the entry
      .mockResolvedValueOnce(null as never) // no overlap
    vi.mocked(db.timeEntry.update).mockImplementation((async (args: { data: object }) => ({
      id: 'te-1',
      technicianName: TECH.name,
      ...args.data,
    })) as never)

    const result = await correctTimeEntry({
      id: 'te-1',
      date: '2026-09-21',
      startTime: '07:45',
      endTime: '10:15',
    })

    expect(result.success).toBe(true)
    const call = vi.mocked(db.timeEntry.update).mock.calls[0][0] as {
      where: object
      data: Record<string, unknown>
    }
    expect(call.data).not.toHaveProperty('technicianId')
    expect(call.data).not.toHaveProperty('serviceRecordId')
    expect(call.data).toMatchObject({ adjustedById: 'user-1', adjustedByName: 'Mere Manager' })
    // The overlap check does not trip over the entry being corrected.
    expect(wheres(vi.mocked(db.timeEntry.findFirst))[1]).toMatchObject({ id: { not: 'te-1' } })
    await flush()
    expect(auditActions()).toContain('timeEntry.correct')
  })

  it('will not reopen a stopped entry', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValueOnce(STOPPED as never)
    const result = await correctTimeEntry({
      id: 'te-1',
      date: '2026-09-21',
      startTime: '08:00',
      endTime: '',
    })
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/needs an end time/)
    expect(db.timeEntry.update).not.toHaveBeenCalled()
  })
})

describe('stopTimeEntry', () => {
  it('stops a running clock now, conditionally on it still running', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue({
      id: 'te-1',
      startedAt: new Date(Date.now() - 90 * 60_000),
      endedAt: null,
      technicianName: TECH.name,
      serviceRecord: { vehicleId: 'veh-1' },
    } as never)

    const result = await stopTimeEntry({ id: 'te-1' })

    expect(result.data).toMatchObject({ alreadyStopped: false, minutes: 90 })
    expect(vi.mocked(db.timeEntry.updateMany).mock.calls[0][0]).toMatchObject({
      where: { id: 'te-1', organizationId: ORG, endedAt: null },
      data: { adjustedById: 'user-1' },
    })
    await flush()
    expect(auditActions()).toContain('timeEntry.stop')
  })

  it('is harmless on a clock that has already stopped', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue({
      id: 'te-1',
      startedAt: new Date('2026-09-21T08:00:00Z'),
      endedAt: new Date('2026-09-21T09:00:00Z'),
      technicianName: TECH.name,
      serviceRecord: null,
    } as never)

    const result = await stopTimeEntry({ id: 'te-1' })

    expect(result.success).toBe(true)
    expect(result.data?.alreadyStopped).toBe(true)
    expect(db.timeEntry.updateMany).not.toHaveBeenCalled()
    await flush()
    expect(auditActions()).not.toContain('timeEntry.stop')
  })
})

describe('deleteTimeEntry', () => {
  it('deletes inside the workshop and keeps what it said in the audit log', async () => {
    const entry = {
      id: 'te-1',
      startedAt: new Date('2026-09-21T08:00:00Z'),
      endedAt: new Date('2026-09-21T09:00:00Z'),
      note: 'duplicate',
      source: 'web',
      technicianId: 'tech-1',
      technicianName: TECH.name,
      serviceRecordId: 'sr-1',
      serviceRecord: { vehicleId: 'veh-1' },
    }
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue(entry as never)

    const result = await deleteTimeEntry({ id: 'te-1' })

    expect(result.success).toBe(true)
    expect(vi.mocked(db.timeEntry.deleteMany).mock.calls[0][0]).toEqual({
      where: { id: 'te-1', organizationId: ORG },
    })
    await flush()
    const event = vi
      .mocked(logAuditAfterResponse)
      .mock.calls.map(
        (call) => call[1] as { action: string; metadata?: { deleted?: { note?: string } } }
      )
      .find((e) => e.action === 'timeEntry.delete')
    expect(event?.metadata?.deleted?.note).toBe('duplicate')
  })
})

describe('exportTimesheetCsv', () => {
  it('reads in bounded pages and writes one row per entry', async () => {
    const make = (i: number) => ({
      id: `te-${String(i).padStart(5, '0')}`,
      startedAt: new Date('2026-09-21T00:00:00Z'),
      endedAt: new Date('2026-09-21T01:00:00Z'),
      endReason: null,
      note: null,
      source: 'web',
      technicianId: 'tech-1',
      technicianName: TECH.name,
      adjustedByName: null,
      adjustedAt: null,
      serviceRecord: null,
    })
    vi.mocked(db.timeEntry.findMany)
      .mockResolvedValueOnce(Array.from({ length: 1000 }, (_, i) => make(i)) as never)
      .mockResolvedValueOnce(Array.from({ length: 5 }, (_, i) => make(1000 + i)) as never)

    const result = await exportTimesheetCsv({ from: '2026-09-21', to: '2026-09-27' })

    expect(result.success).toBe(true)
    expect(result.data?.rowCount).toBe(1005)
    expect(result.data?.truncated).toBe(false)
    expect(result.data?.filename).toBe('timesheet_2026-09-21_to_2026-09-27.csv')
    const calls = vi
      .mocked(db.timeEntry.findMany)
      .mock.calls.map((c) => c[0] as Record<string, unknown>)
    expect(calls).toHaveLength(2)
    expect(calls[0]).toMatchObject({ take: 1000, where: { organizationId: ORG } })
    expect(calls[1]).toMatchObject({ skip: 1, cursor: { id: 'te-00999' } })
    expect(result.data?.csv.split('\r\n')).toHaveLength(1006)
    await flush()
    expect(auditActions()).toContain('timeEntry.export')
  })
})
