import { z } from 'zod'

export const toggleSuperAdminSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
  isSuperAdmin: z.boolean(),
})

export const markEmailVerifiedSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
})

export const deleteUserSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
})

export const deleteOrganizationSchema = z.object({
  organizationId: z.string().min(1, 'Organization ID is required'),
})

export const userSortFields = ['name', 'email', 'createdAt', 'lastSeen', 'isSuperAdmin'] as const
export type UserSortField = (typeof userSortFields)[number]

export const adminSearchSchema = z.object({
  search: z.string().optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
  sortBy: z.enum(userSortFields).default('lastSeen'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
})

export type ToggleSuperAdminInput = z.infer<typeof toggleSuperAdminSchema>
export type DeleteUserInput = z.infer<typeof deleteUserSchema>
export type DeleteOrganizationInput = z.infer<typeof deleteOrganizationSchema>
export type AdminSearchInput = z.infer<typeof adminSearchSchema>

export const grantablePlans = ['starter', 'small', 'team', 'large'] as const
export const grantDurations = ['forever', '1m', '3m', '6m', '1y'] as const

export const grantOrganizationAccessSchema = z.object({
  organizationId: z.string().min(1, 'Organization ID is required'),
  plan: z.enum(grantablePlans),
  duration: z.enum(grantDurations),
})

export const revokeOrganizationAccessSchema = z.object({
  organizationId: z.string().min(1, 'Organization ID is required'),
})

export type GrantOrganizationAccessInput = z.infer<typeof grantOrganizationAccessSchema>
export type GrantablePlan = (typeof grantablePlans)[number]
export type GrantDuration = (typeof grantDurations)[number]
