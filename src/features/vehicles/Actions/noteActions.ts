'use server'

import { db } from '@/lib/db'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { createNoteSchema, updateNoteSchema } from '../Schema/noteSchema'
import { revalidatePath } from 'next/cache'

export async function getNotesPaginated(
  vehicleId: string,
  params: { page?: number; pageSize?: number }
) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const page = params.page || 1
        const pageSize = params.pageSize || 10
        const skip = (page - 1) * pageSize

        const vehicle = await tx.vehicle.findFirst({
          where: { id: vehicleId, organizationId },
        })
        // Deleted or foreign-org vehicle: empty result instead of an error, since
        // this runs during the post-delete re-render of the vehicle page.
        if (!vehicle) {
          return { records: [], total: 0, page, pageSize, totalPages: 0 }
        }

        const [records, total] = await Promise.all([
          tx.note.findMany({
            where: { vehicleId },
            orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
            skip,
            take: pageSize,
          }),
          tx.note.count({ where: { vehicleId } }),
        ])

        return {
          records,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}

export async function createNote(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = createNoteSchema.parse(input)
        const vehicle = await tx.vehicle.findFirst({
          where: { id: data.vehicleId, organizationId },
        })
        if (!vehicle) throw new Error('Vehicle not found')

        const note = await tx.note.create({ data })
        revalidatePath(`/vehicles/${data.vehicleId}`)
        return note
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.VEHICLES },
      ],
      audit: ({ result }) => ({
        action: 'note.create',
        entity: 'Note',
        entityId: result.id,
        details: { key: 'note_create', params: { vehicleId: result.vehicleId } },
        metadata: { noteId: result.id, vehicleId: result.vehicleId },
      }),
    }
  )
}

export async function updateNote(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = updateNoteSchema.parse(input)
        const note = await tx.note.findFirst({
          where: { id: data.id, vehicle: { organizationId } },
        })
        if (!note) throw new Error('Note not found')
        await tx.note.update({ where: { id: data.id }, data })
        revalidatePath(`/vehicles/${note.vehicleId}`)
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.VEHICLES },
      ],
    }
  )
}

export async function toggleNotePin(noteId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const note = await tx.note.findFirst({
          where: { id: noteId, vehicle: { organizationId } },
        })
        if (!note) throw new Error('Note not found')

        await tx.note.update({
          where: { id: noteId },
          data: { isPinned: !note.isPinned },
        })
        revalidatePath(`/vehicles/${note.vehicleId}`)
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.VEHICLES },
      ],
    }
  )
}

export async function deleteNote(noteId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const note = await tx.note.findFirst({
          where: { id: noteId, vehicle: { organizationId } },
        })
        if (!note) throw new Error('Note not found')

        await tx.note.delete({ where: { id: noteId } })
        revalidatePath(`/vehicles/${note.vehicleId}`)
        return { noteId }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.VEHICLES },
      ],
      audit: ({ result }) => ({
        action: 'note.delete',
        entity: 'Note',
        entityId: result.noteId,
        details: { key: 'note_delete', params: { id: result.noteId } },
        metadata: { noteId: result.noteId },
      }),
    }
  )
}
