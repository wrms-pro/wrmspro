'use server'
// @ts-nocheck

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'
import { notificationBus } from '@/lib/notification-bus'
import {
  assignTechnicianSchema,
  moveJobSchema,
  unassignJobSchema,
} from '../../Schema/workboardSchema'
import {
  INSPECTION_JOB_SELECT,
  ON_BOARD,
  SERVICE_JOB_SELECT,
  VEHICLE_SELECT,
  inspectionToJob,
  serviceRecordToJob,
} from './mappers'
import type { WorkBoardJob, WorkBoardSettings } from './types'
import { alertJobActivity } from '@/features/notifications/Lib/jobActivityAlerts'

export async function getBoardJobs(weekStart: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const start = new Date(weekStart)
        const end = new Date(start)
        end.setDate(end.getDate() + 7)

        const [serviceRecords, inspections] = await Promise.all([
          tx.serviceRecord.findMany({
            where: {
              organizationId,
              AND: [
                ON_BOARD,
                {
                  OR: [
                    { startDateTime: { gte: start, lt: end } },
                    { endDateTime: { gt: start, lte: end } },
                    { startDateTime: { lte: start }, endDateTime: { gte: end } },
                    { startDateTime: null },
                  ],
                },
              ],
            },
            select: SERVICE_JOB_SELECT,
            orderBy: { sortOrder: 'asc' },
          }),
          tx.inspection.findMany({
            where: {
              organizationId,
              AND: [
                ON_BOARD,
                {
                  OR: [
                    { startDateTime: { gte: start, lt: end } },
                    { endDateTime: { gt: start, lte: end } },
                    { startDateTime: { lte: start }, endDateTime: { gte: end } },
                    { startDateTime: null },
                  ],
                },
              ],
            },
            select: INSPECTION_JOB_SELECT,
            orderBy: { sortOrder: 'asc' },
          }),
        ])

        const jobs: WorkBoardJob[] = [
          ...serviceRecords.map(serviceRecordToJob),
          ...inspections.map(inspectionToJob),
        ]
        jobs.sort((a, b) => a.sortOrder - b.sortOrder)

        return jobs
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.WORK_BOARD },
      ],
    }
  )
}

export async function getUnassignedJobs() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const [serviceRecords, inspections] = await Promise.all([
          tx.serviceRecord.findMany({
            where: {
              organizationId,
              technicianId: null,
              workBayId: null,
              status: { in: ['pending', 'in-progress', 'waiting-parts', 'scheduled'] },
            },
            select: {
              id: true,
              title: true,
              status: true,
              vehicle: { select: VEHICLE_SELECT },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
          }),
          tx.inspection.findMany({
            where: {
              organizationId,
              technicianId: null,
              workBayId: null,
              status: { in: ['in_progress', 'pending'] },
            },
            select: {
              id: true,
              status: true,
              vehicle: { select: VEHICLE_SELECT },
              template: { select: { name: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
          }),
        ])

        return { serviceRecords, inspections }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.WORK_BOARD },
      ],
    }
  )
}

export async function assignTechnician(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = assignTechnicianSchema.parse(input)

        const tech = await tx.technician.findFirst({
          where: { id: data.technicianId, organizationId },
        })
        if (!tech) throw new Error('Technician not found')

        let job: WorkBoardJob

        const timeData =
          data.startDateTime && data.endDateTime
            ? { startDateTime: data.startDateTime, endDateTime: data.endDateTime }
            : {}

        if (data.type === 'serviceRecord') {
          const owned = await tx.serviceRecord.findFirst({
            where: { id: data.id, organizationId },
            select: {
              id: true,
              technicianId: true,
              title: true,
              invoiceNumber: true,
              vehicleId: true,
            },
          })
          if (!owned) throw new Error('Service record not found')
          // Only a real change of hands alerts, not a reorder within a lane.
          if (owned.technicianId !== data.technicianId) {
            await alertJobActivity(organizationId, 'technicianChanged', owned, tech.name)
          }

          const sr = await tx.serviceRecord.update({
            where: { id: data.id },
            data: { technicianId: data.technicianId, techName: tech.name, ...timeData },
            select: SERVICE_JOB_SELECT,
          })
          job = serviceRecordToJob(sr)
        } else {
          const owned = await tx.inspection.findFirst({
            where: { id: data.id, organizationId },
            select: { id: true },
          })
          if (!owned) throw new Error('Inspection not found')

          const insp = await tx.inspection.update({
            where: { id: data.id },
            data: { technicianId: data.technicianId, ...timeData },
            select: INSPECTION_JOB_SELECT,
          })
          job = inspectionToJob(insp)
        }

        notificationBus.emit('workboard', {
          type: 'job_assigned',
          organizationId,
          job,
        })

        revalidatePath('/work-board')
        return job
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.WORK_BOARD },
      ],
    }
  )
}

export async function moveJob(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = moveJobSchema.parse(input)

        const tech = await tx.technician.findFirst({
          where: { id: data.technicianId, organizationId },
        })
        if (!tech) throw new Error('Technician not found')

        let job: WorkBoardJob

        if (data.type === 'serviceRecord') {
          const owned = await tx.serviceRecord.findFirst({
            where: { id: data.id, organizationId },
            select: {
              id: true,
              technicianId: true,
              title: true,
              invoiceNumber: true,
              vehicleId: true,
            },
          })
          if (!owned) throw new Error('Service record not found')
          // Only a real change of hands alerts, not a reorder within a lane.
          if (owned.technicianId !== data.technicianId) {
            await alertJobActivity(organizationId, 'technicianChanged', owned, tech.name)
          }

          const sr = await tx.serviceRecord.update({
            where: { id: data.id },
            data: {
              technicianId: data.technicianId,
              sortOrder: data.sortOrder,
              techName: tech.name,
            },
            select: SERVICE_JOB_SELECT,
          })
          job = serviceRecordToJob(sr)
        } else {
          const owned = await tx.inspection.findFirst({
            where: { id: data.id, organizationId },
            select: { id: true },
          })
          if (!owned) throw new Error('Inspection not found')

          const insp = await tx.inspection.update({
            where: { id: data.id },
            data: {
              technicianId: data.technicianId,
              sortOrder: data.sortOrder,
            },
            select: INSPECTION_JOB_SELECT,
          })
          job = inspectionToJob(insp)
        }

        notificationBus.emit('workboard', {
          type: 'job_moved',
          organizationId,
          job,
        })

        revalidatePath('/work-board')
        return job
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.WORK_BOARD },
      ],
    }
  )
}

export async function unassignJob(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = unassignJobSchema.parse(input)

        if (data.type === 'serviceRecord') {
          const sr = await tx.serviceRecord.findFirst({
            where: { id: data.id, organizationId },
          })
          if (!sr) throw new Error('Service record not found')
          if (sr.technicianId) await alertJobActivity(organizationId, 'technicianChanged', sr)

          await tx.serviceRecord.update({
            where: { id: data.id },
            data: { technicianId: null, techName: null, workBayId: null, sortOrder: 0 },
          })
        } else {
          const insp = await tx.inspection.findFirst({
            where: { id: data.id, organizationId },
          })
          if (!insp) throw new Error('Inspection not found')

          await tx.inspection.update({
            where: { id: data.id },
            data: { technicianId: null, workBayId: null, sortOrder: 0 },
          })
        }

        notificationBus.emit('workboard', {
          type: 'job_unassigned',
          organizationId,
          jobId: data.id,
          jobType: data.type,
        })

        revalidatePath('/work-board')
        return { success: true }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.WORK_BOARD },
      ],
    }
  )
}

export async function getWorkBoardSettings() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const settings = await tx.appSetting.findMany({
          where: {
            organizationId,
            key: {
              in: ['workboard.weekStartDay', 'workboard.workDayStart', 'workboard.workDayEnd'],
            },
          },
        })

        const map: Record<string, string> = {}
        for (const s of settings) {
          map[s.key] = s.value
        }

        // Clamp so a corrupt stored value can never produce NaN week starts downstream
        const parsedWeekStart = parseInt(map['workboard.weekStartDay'] || '1', 10)

        return {
          weekStartDay:
            Number.isInteger(parsedWeekStart) && parsedWeekStart >= 0 && parsedWeekStart <= 6
              ? parsedWeekStart
              : 1,
          workDayStart: map['workboard.workDayStart'] || '07:00',
          workDayEnd: map['workboard.workDayEnd'] || '15:00',
        } as WorkBoardSettings
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.WORK_BOARD },
      ],
    }
  )
}
