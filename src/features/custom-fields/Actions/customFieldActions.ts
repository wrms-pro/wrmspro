'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import {
  createFieldDefinitionSchema,
  updateFieldDefinitionSchema,
} from '../Schema/customFieldSchema'
import { revalidatePath } from 'next/cache'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { requireFeature } from '@/lib/features'

export async function getFieldDefinitions(entityType?: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const where: any = { organizationId }
        if (entityType) where.entityType = entityType

        return tx.customFieldDefinition.findMany({
          where,
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        })
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function createFieldDefinition(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        await requireFeature(organizationId, 'customFields')

        const data = createFieldDefinitionSchema.parse(input)

        const existing = await tx.customFieldDefinition.findFirst({
          where: { organizationId, name: data.name, entityType: data.entityType },
        })
        if (existing) throw new Error('A field with this name already exists for this entity type')

        const field = await tx.customFieldDefinition.create({
          data: { ...data, userId, organizationId },
        })

        revalidatePath('/settings/custom-fields')
        return field
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'customField.create',
        entity: 'CustomFieldDefinition',
        entityId: result.id,
        details: { key: 'customField_create', params: { name: result.name } },
        metadata: { fieldId: result.id, fieldName: result.name, entityType: result.entityType },
      }),
    }
  )
}

export async function updateFieldDefinition(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = updateFieldDefinitionSchema.parse(input)
        const { id, ...rest } = data

        const existing = await tx.customFieldDefinition.findFirst({
          where: { id, organizationId },
        })
        if (!existing) throw new Error('Field not found')

        const field = await tx.customFieldDefinition.update({
          where: { id },
          data: rest,
        })

        revalidatePath('/settings/custom-fields')
        return field
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'customField.update',
        entity: 'CustomFieldDefinition',
        entityId: result.id,
        details: { key: 'customField_update', params: { name: result.name } },
        metadata: { fieldId: result.id, fieldName: result.name },
      }),
    }
  )
}

export async function deleteFieldDefinition(fieldId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const field = await tx.customFieldDefinition.findFirst({
          where: { id: fieldId, organizationId },
        })
        if (!field) throw new Error('Field not found')

        // Sequential, not a batch: a transaction client has no `$transaction`,
        // and the enclosing withTenant already provides the atomicity the batch
        // was there for.
        await tx.customFieldValue.deleteMany({ where: { fieldId } })
        await tx.customFieldDefinition.delete({ where: { id: fieldId } })

        revalidatePath('/settings/custom-fields')
        return { fieldId, fieldName: field.name }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'customField.delete',
        entity: 'CustomFieldDefinition',
        entityId: result.fieldId,
        details: { key: 'customField_delete', params: { name: result.fieldName } },
        metadata: { fieldId: result.fieldId, fieldName: result.fieldName },
      }),
    }
  )
}

export async function getCustomFieldValues(entityId: string, entityType: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const definitions = await tx.customFieldDefinition.findMany({
          where: { organizationId, entityType, isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        })

        const values = await tx.customFieldValue.findMany({
          where: {
            entityId,
            entityType,
            fieldId: { in: definitions.map((d) => d.id) },
          },
        })

        const valuesMap: Record<string, string> = {}
        for (const v of values) {
          valuesMap[v.fieldId] = v.value
        }

        return definitions.map((def) => ({
          ...def,
          value: valuesMap[def.id] || '',
        }))
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function saveCustomFieldValues(
  entityId: string,
  entityType: string,
  values: Record<string, string>
) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const definitions = await tx.customFieldDefinition.findMany({
          where: { organizationId, entityType, isActive: true },
        })

        const validFieldIds = new Set(definitions.map((d) => d.id))

        const ops = Object.entries(values)
          .filter(([fieldId]) => validFieldIds.has(fieldId))
          .map(([fieldId, value]) =>
            tx.customFieldValue.upsert({
              where: {
                fieldId_entityId: { fieldId, entityId },
              },
              create: { fieldId, entityId, entityType, value },
              update: { value },
            })
          )

        // Same transaction, issued one at a time: `tx.$transaction` does not
        // exist, and everything here already shares the enclosing one.
        for (const op of ops) await op
        return { saved: true }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}
