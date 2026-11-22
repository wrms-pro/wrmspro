'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { absenceInputSchema } from '../Schema/calendarSchema'

const MANAGE = [{ action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS }]

function revalidate() {
  revalidatePath('/settings/opening-hours')
  revalidatePath('/workboard')
  revalidatePath('/book')
}

export interface AbsenceView {
  id: string
  technicianId: string
  technicianName: string
  startDate: string
  endDate: string
  startTime: string | null
  endTime: string | null
  reason: string
  note: string | null
}

export async function listAbsences() {
  return withAuth(
    async ({ organizationId }): Promise<AbsenceView[]> =>
      withTenant(organizationId, async (tx) => {
        const rows = await tx.technicianAbsence.findMany({
          where: { organizationId },
          include: { technician: { select: { name: true } } },
          orderBy: { startDate: 'asc' },
        })

        return rows.map((r) => ({
          id: r.id,
          technicianId: r.technicianId,
          technicianName: r.technician.name,
          startDate: r.startDate.toISOString().slice(0, 10),
          endDate: r.endDate.toISOString().slice(0, 10),
          startTime: r.startTime,
          endTime: r.endTime,
          reason: r.reason,
          note: r.note,
        }))
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function createAbsence(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = absenceInputSchema.parse(input)

      return withTenant(organizationId, async (tx) => {
        const tech = await tx.technician.findFirst({
          where: { id: data.technicianId, organizationId },
          select: { id: true, name: true },
        })
        if (!tech) throw new Error('Technician not found')

        const created = await tx.technicianAbsence.create({
          data: {
            organizationId,
            technicianId: data.technicianId,
            startDate: new Date(`${data.startDate}T00:00:00.000Z`),
            endDate: new Date(`${data.endDate}T00:00:00.000Z`),
            startTime: data.startTime || null,
            endTime: data.endTime || null,
            reason: data.reason,
            note: data.note || null,
          },
        })

        revalidate()
        return {
          id: created.id,
          technicianId: created.technicianId,
          technicianName: tech.name,
          startDate: data.startDate,
          endDate: data.endDate,
          startTime: created.startTime,
          endTime: created.endTime,
          reason: created.reason,
          note: created.note,
        }
      })
    },
    {
      requiredPermissions: MANAGE,
      audit: ({ result }) => ({
        action: 'settings.absence.create',
        entity: 'TechnicianAbsence',
        entityId: result.id,
        message: `Booked leave for technician "${result.technicianName}" (${result.startDate} to ${result.endDate})`,
      }),
    }
  )
}

export async function updateAbsence(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = absenceInputSchema.parse(input)
      if (!data.id) throw new Error('Absence ID is required')

      return withTenant(organizationId, async (tx) => {
        const existing = await tx.technicianAbsence.findFirst({
          where: { id: data.id, organizationId },
        })
        if (!existing) throw new Error('Absence record not found')

        const tech = await tx.technician.findFirst({
          where: { id: data.technicianId, organizationId },
          select: { id: true, name: true },
        })
        if (!tech) throw new Error('Technician not found')

        const updated = await tx.technicianAbsence.update({
          where: { id: existing.id },
          data: {
            technicianId: data.technicianId,
            startDate: new Date(`${data.startDate}T00:00:00.000Z`),
            endDate: new Date(`${data.endDate}T00:00:00.000Z`),
            startTime: data.startTime || null,
            endTime: data.endTime || null,
            reason: data.reason,
            note: data.note || null,
          },
        })

        revalidate()
        return {
          id: updated.id,
          technicianId: updated.technicianId,
          technicianName: tech.name,
          startDate: data.startDate,
          endDate: data.endDate,
          startTime: updated.startTime,
          endTime: updated.endTime,
          reason: updated.reason,
          note: updated.note,
        }
      })
    },
    {
      requiredPermissions: MANAGE,
      audit: ({ result }) => ({
        action: 'settings.absence.update',
        entity: 'TechnicianAbsence',
        entityId: result.id,
        message: `Updated leave for technician "${result.technicianName}"`,
      }),
    }
  )
}

export async function deleteAbsence(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const existing = await tx.technicianAbsence.findFirst({
          where: { id, organizationId },
          include: { technician: { select: { name: true } } },
        })
        if (!existing) throw new Error('Absence record not found')

        await tx.technicianAbsence.delete({ where: { id: existing.id } })

        revalidate()
        return { id: existing.id, technicianName: existing.technician.name }
      }),
    {
      requiredPermissions: MANAGE,
      audit: ({ result }) => ({
        action: 'settings.absence.delete',
        entity: 'TechnicianAbsence',
        entityId: result.id,
        message: `Removed leave record for "${result.technicianName}"`,
      }),
    }
  )
}
